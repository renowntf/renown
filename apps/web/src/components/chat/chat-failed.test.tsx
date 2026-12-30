import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import type { ChatLine } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { ChatFailed as ChatFailedType } from "./chat-failed";
import type * as PartyChatModule from "./use-party-chat";

// Example data only: the party and its line are made up.

const LINE: ChatLine = {
	at: "2026-12-01T12:00:00.000Z",
	author: {
		avatar: null,
		name: "Example Gray",
		steamId: "76561198000009002",
	},
	badges: null,
	id: "17645904000000000",
	kind: "player",
	mentions: [],
	replyTo: null,
	source: { kind: "web" },
	system: null,
	text: "need a medic",
};

const realFetch = globalThis.fetch;
let ChatFailed: typeof ChatFailedType;
let chat: typeof PartyChatModule;
let answers = false;
let reads = 0;

function answer(): Promise<Response> {
	reads += 1;
	return Promise.resolve(
		answers
			? Response.json({ hasOlder: false, lines: [LINE], partyId: "p1" })
			: Response.json({ error: "Try again soon" }, { status: 503 })
	);
}

const settle = () => new Promise((done) => setTimeout(done, 5));

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	globalThis.fetch = answer as unknown as typeof fetch;
	({ ChatFailed } = await import("./chat-failed"));
	chat = await import("./use-party-chat");
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

describe("a chat that could not be read", () => {
	test("says so with a button, in the party room for either read", () => {
		const failed = { error: "Try again soon", status: "error" } as const;
		const ready = { error: null, status: "ready" } as const;
		const html = renderToStaticMarkup(
			<ChatFailed chat={ready} party={failed} room="party" />
		);
		expect(html).toContain("Try again soon");
		expect(html).toContain("<button");
		// Without the global answer nobody can write in the party room.
		expect(
			renderToStaticMarkup(
				<ChatFailed chat={failed} party={ready} room="party" />
			)
		).toContain("Try again soon");
		expect(
			renderToStaticMarkup(
				<ChatFailed chat={ready} party={failed} room="global" />
			)
		).toBe("");
	});

	test("the party chat is read again when asked, not on its own", async () => {
		const start = chat.partyChatStore.get();
		chat.partyChatStore.set({ ...start, partyId: "p1" });
		const stop = chat.followPartyChat("p1");
		try {
			await settle();
			expect(chat.partyChatStore.get().status).toBe("error");
			expect(reads).toBe(1);

			answers = true;
			chat.partyChatActions.retry();
			expect(chat.partyChatStore.get().status).toBe("loading");
			await settle();
			expect(chat.partyChatStore.get().status).toBe("ready");
			expect(chat.partyChatStore.get().lines.map((l) => l.text)).toEqual([
				"need a medic",
			]);

			chat.partyChatActions.retry();
			await settle();
			expect(reads).toBe(2);
		} finally {
			stop();
			chat.partyChatStore.set(start);
		}
	});
});
