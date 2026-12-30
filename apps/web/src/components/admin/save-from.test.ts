import { describe, expect, test } from "bun:test";

import { saveFrom } from "./save-from";

// A staff form that two admins have open. Example numbers only.

const OPENED = { hours: 20 };
const TYPED = { hours: 30 };
const THEIRS = { hours: 60 };

const save = (error: string | null, now: { hours: number } | null) =>
	saveFrom({
		from: OPENED,
		read: () => Promise.resolve(now),
		save: () => Promise.resolve(error),
		to: TYPED,
	});

describe("Saving a staff form", () => {
	test("saved, the next save is made from what was saved", async () => {
		expect(await save(null, null)).toEqual({ error: null, from: TYPED });
	});

	test("refused over another admin's save, it shows what is set now", async () => {
		expect(await save("Somebody changed it", THEIRS)).toEqual({
			error: "Somebody changed it",
			from: THEIRS,
		});
	});

	test("refused for another reason, what was typed stays", async () => {
		expect((await save("Not now", { ...OPENED })).from).toBe(OPENED);
		expect((await save("Could not reach the API", null)).from).toBe(OPENED);
	});
});
