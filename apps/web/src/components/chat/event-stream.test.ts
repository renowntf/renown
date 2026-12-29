import { beforeAll, describe, expect, test } from "bun:test";
import { EVENT_READY } from "@renown/game-data";

import type * as EventStream from "./event-stream";

// The pure parts of the site's event stream: which topics one connection
// asks for, its address and how long it waits to try again.

let stream: typeof EventStream;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	stream = await import("./event-stream");
});

const follower = (...topics: string[]) => ({ onEvent() {}, topics });

describe("Event stream", () => {
	test("one connection asks for every follower's topics, each once, sorted", () => {
		expect(
			stream.wantedTopics([
				follower("live-counts"),
				follower("chat", "live-counts"),
				follower("chat:me"),
			])
		).toBe("chat,chat:me,live-counts");
		expect(stream.wantedTopics([])).toBe("");
	});

	test("the address names the topics and the tab, and resumes after the last event", () => {
		const first = new URL(
			stream.streamUrl("https://api.example", "chat,live-counts", "tab1", "")
		);
		expect(first.origin).toBe("https://api.example");
		expect(first.pathname).toBe("/api/renown/events");
		expect(first.searchParams.get("topics")).toBe("chat,live-counts");
		expect(first.searchParams.get("tab")).toBe("tab1");
		expect(first.searchParams.has("lastEventId")).toBe(false);
		const again = new URL(
			stream.streamUrl(
				"https://api.example",
				"chat",
				"tab1",
				"1764590400000012"
			)
		);
		expect(again.searchParams.get("lastEventId")).toBe("1764590400000012");
	});

	test("a refused connection is tried again later and later, up to half a minute", () => {
		expect(stream.retryDelay(0)).toBe(1000);
		expect(stream.retryDelay(1)).toBe(3000);
		expect(stream.retryDelay(2)).toBe(10_000);
		expect(stream.retryDelay(3)).toBe(30_000);
		expect(stream.retryDelay(50)).toBe(30_000);
		expect(stream.retryDelay(-1)).toBe(1000);
	});

	test("a tab id is one the API takes, and differs per tab", () => {
		const one = stream.newTabId();
		expect(one).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
		expect(stream.newTabId()).not.toBe(one);
	});

	test("the first stream tells its followers it is ready, once", async () => {
		// A browser of three parts: the followers live in the page.
		const opened: FakeSource[] = [];
		class FakeSource {
			static readonly CLOSED = 2;
			onerror: (() => void) | null = null;
			onmessage: ((message: { data: string }) => void) | null = null;
			readyState = 1;
			constructor() {
				opened.push(this);
			}
			close() {
				this.readyState = FakeSource.CLOSED;
			}
			say(event: object) {
				this.onmessage?.({ data: JSON.stringify(event) });
			}
		}
		const page = globalThis as unknown as Record<string, unknown>;
		const before = ["document", "EventSource", "window"].map(
			(name) => [name, Object.getOwnPropertyDescriptor(page, name)] as const
		);
		const put = (name: string, value: unknown) =>
			Object.defineProperty(page, name, { configurable: true, value });
		put("EventSource", FakeSource);
		put("document", {
			addEventListener() {},
			visibilityState: "visible",
		});
		put("window", { clearTimeout, setTimeout });
		try {
			let ready = 0;
			const stop = stream.followStream({
				onEvent() {},
				onReady() {
					ready += 1;
				},
				topics: ["support:me"],
			});
			await Bun.sleep(0);
			expect(opened).toHaveLength(1);
			const event = (type: string, data: object | null) => ({
				at: "2026-12-01T12:00:00.000Z",
				data,
				id: "",
				topic: "stream",
				type,
			});
			opened[0]?.say(event(EVENT_READY, { lastId: "1764590400000001" }));
			expect(ready).toBe(1);
			// A reconnect resumes after the last event, so nothing was missed.
			opened[0]?.say(event(EVENT_READY, { lastId: "1764590400000009" }));
			expect(ready).toBe(1);
			stop();
			await Bun.sleep(0);
			expect(opened[0]?.readyState).toBe(FakeSource.CLOSED);
		} finally {
			for (const [name, descriptor] of before) {
				if (descriptor) {
					Object.defineProperty(page, name, descriptor);
				} else {
					delete page[name];
				}
			}
		}
	});
});
