import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import {
	type ChatLine,
	EVENT_READY,
	EVENT_RESET,
	PARTY_CHAT_EVENTS,
} from "@renown/game-data";

import type * as StreamModule from "./event-stream";
import type * as PartyChatModule from "./use-party-chat";

// The number of party lines the merc has not seen, over a stream that was
// gone too long to resume. Example data only: the party and lines are made up.

const ME = "76561198000009001";
const FRIEND = "76561198000009002";
const PARTY = "example-party";

function line(index: number, steamId = FRIEND): ChatLine {
	const at = Date.parse("2026-12-01T12:00:00.000Z") + index * 1000;
	return {
		at: new Date(at).toISOString(),
		author: { avatar: null, name: "Example Merc", steamId },
		badges: null,
		id: `${at}0000`,
		kind: "player",
		mentions: [],
		replyTo: null,
		source: { kind: "web" },
		system: null,
		text: `line ${index}`,
	};
}

class FakeSource {
	static readonly CLOSED = 2;
	static last: FakeSource | null = null;
	onerror: (() => void) | null = null;
	onmessage: ((message: { data: string }) => void) | null = null;
	readyState = 1;
	constructor() {
		FakeSource.last = this;
	}
	close() {
		this.readyState = FakeSource.CLOSED;
	}
}

function say(type: string, data: unknown): void {
	FakeSource.last?.onmessage?.({
		data: JSON.stringify({ data, id: "", topic: `party:${PARTY}`, type }),
	});
}

const page = globalThis as unknown as Record<string, unknown>;
const real = ["document", "EventSource", "fetch", "window"].map(
	(name) => [name, Object.getOwnPropertyDescriptor(page, name)] as const
);
const put = (name: string, value: unknown) =>
	Object.defineProperty(page, name, {
		configurable: true,
		value,
		writable: true,
	});
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

let chat: typeof PartyChatModule;
let stream: typeof StreamModule;
let start: PartyChatModule.PartyChatState;
/** The lines the API has. */
let stored: ChatLine[] = [];

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	chat = await import("./use-party-chat");
	stream = await import("./event-stream");
	start = chat.partyChatStore.get();
	put("EventSource", FakeSource);
	put("document", { addEventListener() {}, visibilityState: "visible" });
	put("window", { clearTimeout, setTimeout });
	put("fetch", () =>
		Promise.resolve(
			Response.json({ hasOlder: false, lines: stored, partyId: PARTY })
		)
	);
});

afterAll(() => {
	for (const [name, descriptor] of real) {
		if (descriptor) {
			Object.defineProperty(page, name, descriptor);
		} else {
			delete page[name];
		}
	}
});

beforeEach(() => {
	stored = [line(1), line(2)];
	chat.partyChatStore.set({ ...start, partyId: PARTY });
});

/** Runs a test while the party's chat is followed and its first read is in. */
async function following(run: () => Promise<void>): Promise<void> {
	const stop = chat.followPartyChat(PARTY, ME);
	try {
		await settle();
		await run();
	} finally {
		stop();
		await settle();
		chat.partyChatStore.set(start);
	}
}

const unread = () => chat.partyChatStore.get().unread;

test("a lost connection keeps the unread number and adds what was missed (#930)", async () => {
	chat.partyChatStore.set(start);
	let stop = chat.keepPartyChat({
		enabled: true,
		partyId: PARTY,
		steamId: ME,
	});
	try {
		await settle();
		say(PARTY_CHAT_EVENTS.line, line(3));
		expect(unread()).toBe(1);

		stop?.();
		// The page shows no party while it has no connection.
		stop = chat.keepPartyChat({ enabled: false, partyId: null, steamId: null });
		expect(unread()).toBe(1);
		expect(chat.partyChatStore.get().lines).toHaveLength(3);

		stored = [line(1), line(2), line(3), line(4), line(5, ME)];
		stop = chat.keepPartyChat({ enabled: true, partyId: PARTY, steamId: ME });
		await settle();
		expect(chat.partyChatStore.get().lines).toHaveLength(5);
		expect(unread()).toBe(2);
	} finally {
		stop?.();
		await settle();
		chat.partyChatStore.set(start);
	}
});

test("another party, no party or another reader starts at zero (#930)", async () => {
	const kept = {
		...start,
		lines: [line(1)],
		partyId: PARTY,
		paused: true,
		readerId: ME,
		status: "ready",
		unread: 3,
	} as const;
	const back = (partyId: string | null, steamId: string | null) => {
		chat.partyChatStore.set(kept);
		chat.keepPartyChat({ enabled: true, partyId, steamId })?.();
		return unread();
	};
	try {
		expect(back(PARTY, ME)).toBe(3);
		expect(back("example-party-2", ME)).toBe(0);
		expect(back(null, ME)).toBe(0);
		expect(back(PARTY, FRIEND)).toBe(0);
	} finally {
		await settle();
		chat.partyChatStore.set(start);
	}
});

test("lines missed while the stream was gone are counted once", async () => {
	await following(async () => {
		// What was said before the page opened is not new.
		expect(chat.partyChatStore.get().lines).toHaveLength(2);
		expect(unread()).toBe(0);

		stored = [...stored, line(3), line(4, ME), line(5)];
		say(EVENT_RESET, null);
		await settle();
		expect(chat.partyChatStore.get().lines).toHaveLength(5);
		expect(unread()).toBe(2);

		say(EVENT_RESET, null);
		await settle();
		expect(unread()).toBe(2);
	});
});

test("a line that came between the first read and the stream is not missed", async () => {
	stream.forgetStream();
	try {
		await following(async () => {
			expect(chat.partyChatStore.get().lines).toHaveLength(2);
			stored = [...stored, line(3)];
			say(EVENT_READY, { lastId: "17645904000000001" });
			await settle();
			expect(chat.partyChatStore.get().lines).toHaveLength(3);
			expect(unread()).toBe(1);
		});
	} finally {
		stream.forgetStream();
	}
});

test("a line the merc sent from another tab is not unread", async () => {
	await following(async () => {
		say(PARTY_CHAT_EVENTS.line, line(3, ME));
		expect(chat.partyChatStore.get().lines).toHaveLength(3);
		expect(unread()).toBe(0);
		say(PARTY_CHAT_EVENTS.line, line(4));
		expect(unread()).toBe(1);
	});
});
