import { afterAll, beforeEach, expect, setSystemTime } from "bun:test";
import {
	type ChatLine,
	parseStreamEvent,
	type RenownStreamEvent,
} from "@renown/game-data";

import { CLIENT_IP_HEADER } from "./lib/client-ip";
import {
	database,
	downCollections,
	postJson,
	queueTuning,
	request,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// What the chat route tests share: example mercs, signing in, posting, and
// reading the event stream. Example data only: every name, Steam ID and
// line is made up.

const { forgetChatBadges } = await import("./chat/chat-badges");
const { forgetChatRates } = await import("./chat/chat-rate");
const { forgetLiveCounts } = await import("./live-counts");
const { eventBus } = await import("./events");
const { openStreamCount, streamLimits, streamTuning } = await import(
	"./events/streams"
);
const STREAM_LIMITS = { ...streamLimits };
const STREAM_TUNING = { ...streamTuning };

export {
	database,
	downCollections,
	eventBus,
	openStreamCount,
	postJson,
	request,
	setSession,
	streamLimits,
	streamTuning,
	syncToken,
};

export const START = Date.parse("2026-12-01T12:00:00.000Z");
let clock = START;
/** The queue's own lobby time, put back after the chat tests. */
const lobbyMs = queueTuning.lobbyMs;

/** Moves the API's clock on. */
export function advance(ms: number): void {
	clock += ms;
	setSystemTime(new Date(clock));
}

export interface TestMerc {
	id: string;
	name: string;
	steamId: string;
}

export const ada: TestMerc = {
	id: "chat-merc-1",
	name: "Example Saxton",
	steamId: "76561198000009001",
};
export const ben: TestMerc = {
	id: "chat-merc-2",
	name: "Example Gray",
	steamId: "76561198000009002",
};
export const cal: TestMerc = {
	id: "chat-merc-3",
	name: "Example Pauling",
	steamId: "76561198000009003",
};
/** Signed in by email only: no Steam account is linked. */
export const noSteam = { id: "chat-merc-4", name: "Example Email" };
export const admin: TestMerc = {
	id: "chat-admin",
	name: "Example Admin",
	steamId: "76561198000009099",
};
/** Signed in with a role that is not `admin`: no admin route takes it. */
export const mod: TestMerc = {
	id: "chat-mod",
	name: "Example Mod",
	steamId: "76561198000009098",
};

/** Signs a merc in (null signs out), with a role when given. */
export function signIn(
	merc: { id: string; name: string } | null,
	role?: "admin" | "mod" | "user"
): void {
	setSession(
		merc ? { user: { id: merc.id, image: null, name: merc.name, role } } : null
	);
}

export async function send(
	method: "DELETE" | "POST",
	path: string,
	body?: unknown,
	headers: Record<string, string> = {}
): Promise<{ data: Record<string, unknown>; response: Response }> {
	const response = await request(path, {
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
		headers: { "content-type": "application/json", ...headers },
		method,
	});
	return {
		data: (await response.json()) as Record<string, unknown>,
		response,
	};
}

/** Posts a line as the signed-in merc. */
export function say(
	text: string,
	extra: Record<string, unknown> = {},
	headers: Record<string, string> = {}
) {
	return send("POST", "/api/renown/chat", { text, ...extra }, headers);
}

/** Posts a line that must be taken, and answers it. */
export async function said(text: string): Promise<ChatLine> {
	const { data, response } = await say(text);
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(201);
	return data.line as ChatLine;
}

export async function history(query = ""): Promise<{
	hasOlder: boolean;
	lines: ChatLine[];
	me: Record<string, unknown> | null;
}> {
	const response = await request(`/api/renown/chat${query}`);
	expect(response.status).toBe(200);
	return (await response.json()) as Awaited<ReturnType<typeof history>>;
}

export interface TestStream {
	/** Closes the stream, as a tab does when it goes. */
	close(): Promise<void>;
	/** How many keepalive comment lines came so far. */
	comments(): number;
	/** The next message, whatever its type. */
	next(): Promise<RenownStreamEvent>;
	/** The next message of a type, skipping others. */
	nextOf(type: string): Promise<RenownStreamEvent>;
	response: Response;
}

const openStreams = new Set<TestStream>();

/** Opens the event stream for some topics and reads its messages. */
export async function openStream(
	topics: string,
	options: {
		/** The visitor's address, as the edge proxy reports it. */
		address?: string;
		/** More request headers, as a visitor could send them. */
		headers?: Record<string, string>;
		lastEventId?: string;
		tab?: string;
	} = {}
): Promise<TestStream> {
	const tab = options.tab ? `&tab=${options.tab}` : "";
	const response = await request(`/api/renown/events?topics=${topics}${tab}`, {
		headers: {
			...(options.lastEventId ? { "last-event-id": options.lastEventId } : {}),
			...options.headers,
			...(options.address ? { [CLIENT_IP_HEADER]: options.address } : {}),
		},
	});
	const reader = response.body?.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	let comments = 0;
	async function next(): Promise<RenownStreamEvent> {
		if (!reader) {
			throw new Error("The stream has no body");
		}
		for (;;) {
			const split = buffer.indexOf("\n\n");
			if (split >= 0) {
				const block = buffer.slice(0, split);
				buffer = buffer.slice(split + 2);
				comments += block.startsWith(":") ? 1 : 0;
				const data = block
					.split("\n")
					.filter((line) => line.startsWith("data:"))
					.map((line) => line.slice(5).trim())
					.join("\n");
				const event = data ? parseStreamEvent(data) : null;
				if (event) {
					return event;
				}
				continue;
			}
			const chunk = await Promise.race([
				reader.read(),
				new Promise<never>((_, reject) =>
					setTimeout(() => reject(new Error("No stream message came")), 2000)
				),
			]);
			if (chunk.done) {
				throw new Error("The stream closed");
			}
			buffer += decoder.decode(chunk.value, { stream: true });
		}
	}
	const stream: TestStream = {
		async close() {
			openStreams.delete(stream);
			await reader?.cancel();
		},
		comments: () => comments,
		next,
		async nextOf(type) {
			for (;;) {
				const event = await next();
				if (event.type === type) {
					return event;
				}
			}
		},
		response,
	};
	openStreams.add(stream);
	return stream;
}

/** A heartbeat as a game server sends it. */
export function heartbeat(overrides: Record<string, unknown> = {}) {
	return postJson(
		"/api/renown/server-heartbeat",
		{
			connectAddress: "203.0.113.20:27015",
			label: "Example Missions 01",
			map: "mvm_decoy",
			maxPlayers: 6,
			missionId: "mvm-decoy-mission-1",
			mode: "rift",
			players: 0,
			playlistId: "missions",
			sequence: 1,
			serverId: "teufort-01",
			status: "live",
			syncedAt: new Date().toISOString(),
			...overrides,
		},
		{ authorization: `Bearer ${syncToken}` }
	);
}

/** The reset before each chat test. */
export function useChatRoutes(): void {
	useRenownRoutes();
	beforeEach(async () => {
		for (const stream of [...openStreams]) {
			await stream.close();
		}
		database.clear();
		downCollections.clear();
		signIn(null);
		forgetChatRates();
		forgetChatBadges();
		forgetLiveCounts();
		Object.assign(streamLimits, STREAM_LIMITS);
		Object.assign(streamTuning, STREAM_TUNING);
		queueTuning.lobbyMs = 0;
		clock = START;
		setSystemTime(new Date(clock));
		database.seed(
			"account",
			[ada, ben, cal, admin, mod].map((merc) => ({
				accountId: merc.steamId,
				providerId: "steam",
				userId: merc.id,
			}))
		);
	});
	afterAll(async () => {
		for (const stream of [...openStreams]) {
			await stream.close();
		}
		queueTuning.lobbyMs = lobbyMs;
		Object.assign(streamLimits, STREAM_LIMITS);
		Object.assign(streamTuning, STREAM_TUNING);
		setSystemTime();
	});
}
