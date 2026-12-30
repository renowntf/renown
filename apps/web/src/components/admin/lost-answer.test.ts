import { describe, expect, test } from "bun:test";
import type { RenownAdminConfig } from "@renown/game-data";

import { NOT_KNOWN, saveForSure } from "./lost-answer";
import { saveLanded, type VersionedConfig } from "./season-changes";

// A save whose answer never reached the page. Example data only.

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status });

/** Saves 5 with this answer, then reads these values in turn. */
async function save(
	answer: () => Promise<Response>,
	reads: readonly (number | null)[] = []
) {
	const left = [...reads];
	let read = 0;
	const result = await saveForSure<number>({
		landed: (now) => now === 5,
		parse: (body) => (typeof body === "number" ? body : null),
		read: () => {
			read += 1;
			return Promise.resolve(left.shift() ?? null);
		},
		refused: "The server refused it",
		send: answer,
		sleep: () => Promise.resolve(),
	});
	return { read, result };
}

const dropped = () => Promise.reject(new TypeError("Failed to fetch"));

describe("A save", () => {
	test("with an answer reads nothing again", async () => {
		const saved = await save(() => Promise.resolve(json(5)));
		expect(saved).toEqual({ read: 0, result: { data: 5 } });
		const refused = await save(() =>
			Promise.resolve(json({ error: "Changed since" }, 409))
		);
		expect(refused).toEqual({
			read: 0,
			result: { now: null, problem: "Changed since", status: 409 },
		});
	});

	test("whose answer got lost is saved when a read shows it", async () => {
		const badGateway = () =>
			Promise.resolve(new Response("<html>", { status: 502 }));
		const cutOff = () => Promise.resolve(new Response("", { status: 200 }));
		for (const lost of [dropped, badGateway, cutOff]) {
			expect(await save(lost, [5])).toEqual({ read: 1, result: { data: 5 } });
		}
		// It was still under way at the first read, and one read failed.
		expect(await save(dropped, [4, null, 5])).toEqual({
			read: 3,
			result: { data: 5 },
		});
	});

	test("whose answer got lost is not known when no read shows it", async () => {
		expect((await save(dropped, [4, 4, null])).result).toEqual({
			now: 4,
			problem: NOT_KNOWN,
			status: 0,
		});
		expect((await save(dropped)).result).toEqual({
			now: null,
			problem: NOT_KNOWN,
			status: 0,
		});
	});
});

describe("The season after a lost answer", () => {
	const config = (values: object) =>
		values as unknown as RenownAdminConfig as VersionedConfig;
	const sent = config({
		enabledMapIds: ["example-a", "example-b"],
		season: { ends: null, title: "Example" },
		seasonMonthlyFrom: "2026-11",
		version: "2026-12-01T12:00:00.000Z",
	});
	const later = "2026-12-01T12:05:00.000Z";

	test("is saved when a newer version holds everything that was sent", () => {
		const now = {
			enabledMapIds: ["example-a", "example-b"],
			// Fields in another order, and one with its own page.
			season: { title: "Example" },
			tunables: { example: 1 },
			version: later,
		};
		expect(saveLanded(sent, config(now))).toBe(true);
	});

	test("is not saved while the version is the old one, or holds something else", () => {
		expect(saveLanded(sent, sent)).toBe(false);
		const theirs = { ...sent, enabledMapIds: ["example-a"], version: later };
		expect(saveLanded(sent, theirs)).toBe(false);
	});
});
