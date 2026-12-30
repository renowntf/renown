import { describe, expect, test } from "bun:test";

import { parseTimerInvalidRuns, parseTimerRun } from "@/components/timer-parse";
import { eliteXpWords } from "@/components/timer-words";
import { runSentence } from "@/lib/share-data";
import { markWords, mergeLog } from "./admin/admin-log";

// Example data only: the merc and the runs are made up.
const RUN = {
	finishedAt: "2026-12-20T10:00:00.000Z",
	mapId: "mvm_decoy",
	missionId: "mvm_decoy",
	place: null,
	record: null,
	runId: "example-01:run-1",
	splitsMs: [60_000, 120_000],
	squad: [{ displayName: "Example", steamId: "76561198000000001" }],
	timeMs: 120_000,
	title: "Example mission",
};
const CASH = { reason: "cash", wave: 2 };

describe("parseTimerRun", () => {
	test("refuses an answer that is not an object", () => {
		expect(parseTimerRun(null)).toBeNull();
	});

	test("keeps the mark of an invalid run, and none for a run that counts", () => {
		expect(parseTimerRun({ ...RUN, invalid: CASH })?.invalid).toEqual({
			reason: "cash",
			wave: 2,
		});
		expect(parseTimerRun(RUN)?.invalid).toBeNull();
	});

	test("keeps the Elite XP, and says it only for a run that counts", () => {
		const eliteXp = { fiveStarSeconds: 240, secondsSaved: 120, xp: 240 };
		const run = parseTimerRun({ ...RUN, eliteXp });
		expect(run?.eliteXp).toEqual(eliteXp);
		expect(run && eliteXpWords(run)).toBe(
			"Elite XP: 240 each, 120 s faster than five stars"
		);
		const invalid = parseTimerRun({ ...RUN, eliteXp, invalid: CASH });
		expect(invalid && eliteXpWords(invalid)).toBeNull();
		const broken = parseTimerRun({ ...RUN, eliteXp: { xp: "240" } });
		expect(broken && eliteXpWords(broken)).toBeNull();
	});

	test("a shared invalid run says so, and claims no place", () => {
		const run = parseTimerRun({ ...RUN, invalid: CASH });
		const words = run ? runSentence(run) : "";
		expect(words).toContain("invalid run");
		expect(words).toContain("Cash set by command, wave 2");
	});
});

describe("parseTimerInvalidRuns", () => {
	test("leaves out a row without a known reason", () => {
		const list = parseTimerInvalidRuns({
			rows: [{ ...RUN, invalid: CASH }, RUN, { ...RUN, invalid: "cash" }],
			total: 7,
		});
		expect(list?.rows.map((row) => row.invalid.reason)).toEqual(["cash"]);
		expect(list?.total).toBe(7);
		expect(parseTimerInvalidRuns({ rows: "none" })).toBeNull();
	});
});

describe("the staff log", () => {
	test("holds the runs staff marked, by time", () => {
		const run = {
			at: "2026-12-20T10:00:00.000Z",
			by: "Example mod",
			id: "mark-1",
			label: "Marked a run invalid",
			reason: "Example reason",
			target: "Example mission",
		};
		const role = {
			action: "grant_mod",
			at: "2026-12-21T10:00:00.000Z",
			by: { id: "a", name: "Example admin" },
			id: "role-1",
			target: { id: "b", name: "Example" },
		} as never;
		expect(mergeLog([], [role], [run])).toEqual([
			{ at: "2026-12-21T10:00:00.000Z", role },
			{ at: "2026-12-20T10:00:00.000Z", run },
		]);
	});

	test("names who did it, and nobody when the row kept no name", () => {
		const row = {
			at: "2026-12-20T10:00:00.000Z",
			by: "Example admin",
			id: "save-1",
			label: "Saved the season settings",
			reason: "",
			target: null,
		};
		expect(markWords(row)).toBe("Example admin: Saved the season settings");
		expect(markWords({ ...row, by: "", target: "Example" })).toBe(
			"Saved the season settings, Example"
		);
	});
});
