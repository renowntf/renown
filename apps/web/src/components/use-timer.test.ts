import { beforeAll, expect, test } from "bun:test";

import type * as TimerModule from "./use-timer";

// Which of two answers to one path the screen keeps.

let settleLoad: typeof TimerModule.settleLoad;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ settleLoad } = await import("./use-timer"));
});

const ready = (data: number, path = "/a") => ({
	load: { data, status: "ready" as const },
	path,
});
const none = (status: "error" | "missing" | "offline", path = "/a") => ({
	load: { data: null, status },
	path,
});

test("a failed ask keeps the answer that is on screen", () => {
	const before = ready(1);
	expect(settleLoad(before, none("offline"))).toBe(before);
	expect(settleLoad(before, none("error"))).toBe(before);
});

test("a new answer, a 404 and another path replace it", () => {
	const next = ready(2);
	expect(settleLoad(ready(1), next)).toBe(next);
	const gone = none("missing");
	expect(settleLoad(ready(1), gone)).toBe(gone);
	const other = none("error", "/b");
	expect(settleLoad(ready(1), other)).toBe(other);
	const first = none("offline");
	expect(settleLoad(null, first)).toBe(first);
});
