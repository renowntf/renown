import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import {
	convertToModelMessages,
	createUIMessageStreamResponse,
	stepCountIs,
	streamText,
	tool,
	toUIMessageStream,
} from "ai";
import { Document, type DocumentData } from "flexsearch";
import { z } from "zod";

import { isAskAIEnabled } from "@/lib/shared";
import { source } from "@/lib/source";

import type {
	ChatUIMessage,
	SearchTool,
} from "../../../components/ai/search-types";

interface CustomDocument extends DocumentData {
	content: string;
	description: string;
	title: string;
	url: string;
}
const searchServer = createSearchServer();

async function createSearchServer() {
	const search = new Document<CustomDocument>({
		document: {
			id: "url",
			index: ["title", "description", "content"],
			store: true,
		},
	});

	const docs = await chunkedAll(
		source.getPages().map(async (page) => {
			if (!("getText" in page.data)) {
				return null;
			}

			return {
				content: await page.data.getText("processed"),
				description: page.data.description,
				title: page.data.title,
				url: page.url,
			} as CustomDocument;
		})
	);

	for (const doc of docs) {
		if (doc) {
			search.add(doc);
		}
	}

	return search;
}

async function chunkedAll<O>(promises: Promise<O>[]): Promise<O[]> {
	const SIZE = 50;
	const batches = Array.from(
		{ length: Math.ceil(promises.length / SIZE) },
		(_, index) => Promise.all(promises.slice(index * SIZE, (index + 1) * SIZE))
	);
	return (await Promise.all(batches)).flat();
}

const openrouter = createOpenRouter({
	apiKey: process.env.OPENROUTER_API_KEY,
});

// Each question costs money on a public game site, so one address gets a
// handful per minute. In memory, per docs instance: a soft brake, not billing.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 6;
const recent = new Map<string, number[]>();

function allow(ip: string): boolean {
	const now = Date.now();
	const hits = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
	if (hits.length >= MAX_PER_WINDOW) {
		recent.set(ip, hits);
		return false;
	}
	hits.push(now);
	recent.set(ip, hits);
	if (recent.size > 5000) {
		recent.clear();
	}
	return true;
}

const systemPrompt = [
	"You answer questions about Renown, a persistent co-op layer for Team Fortress 2 Mann vs. Machine at renown.tf, using its field manual.",
	"Use the `search` tool to retrieve relevant docs context before answering when needed.",
	"The `search` tool returns raw JSON results from documentation. Use those results to ground your answer and cite sources as markdown links using the document `url` field when available.",
	"If you cannot find the answer in search results, say you do not know and suggest a better search query.",
].join("\n");

export async function POST(req: Request) {
	if (!isAskAIEnabled()) {
		return new Response("Ask AI is not set up on this server.", {
			status: 503,
		});
	}
	const ip =
		req.headers.get("x-real-ip") ??
		req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
		"unknown";
	if (!allow(ip)) {
		return new Response("Too many questions. Try again in a minute.", {
			status: 429,
		});
	}
	const reqJson = await req.json();

	const result = streamText({
		messages: await convertToModelMessages<ChatUIMessage>(
			reqJson.messages ?? [],
			{
				convertDataPart(part) {
					if (part.type === "data-client") {
						return {
							text: `[Client Context: ${JSON.stringify(part.data)}]`,
							type: "text",
						};
					}
				},
			}
		),
		model: openrouter.chat(
			process.env.OPENROUTER_MODEL ?? "anthropic/claude-haiku-4.5"
		),
		stopWhen: stepCountIs(5),
		system: systemPrompt,
		toolChoice: "auto",
		tools: {
			search: searchTool,
		},
	});

	return createUIMessageStreamResponse({
		stream: toUIMessageStream({ stream: result.stream }),
	});
}

const searchTool = tool({
	description: "Search the docs content and return raw JSON results.",
	async execute({ query, limit }) {
		const search = await searchServer;
		return await search.searchAsync(query, {
			enrich: true,
			limit,
			merge: true,
		});
	},
	inputSchema: z.object({
		limit: z.number().int().min(1).max(100).default(10),
		query: z.string(),
	}),
}) satisfies SearchTool;
