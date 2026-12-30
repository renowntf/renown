import { describe, expect, test } from "bun:test";

import {
	foldModeRecords,
	formatModeRecordValue,
	MODE_RECORD_LIMIT,
	type ModeRunRow,
	modeRecordSources,
	parseModeRecords,
} from "./mode-records";

// Each mode keeps its own records from the run rows game servers report:
// a map's fastest clear, and each merc's best run.

let serial = 0;
function row(over: Partial<ModeRunRow>): ModeRunRow {
	serial += 1;
	return {
		map: "mvm_decoy",
		playlistId: "raid",
		runId: `run-${serial}`,
		serverId: "fra-1",
		steamId: `7656119800000${serial}`,
		syncedAt: new Date(Date.UTC(2026, 11, 1, 0, serial)),
		...over,
	};
}

function board(rows: ModeRunRow[], playlistId: string, stat: string) {
	return foldModeRecords(rows, "all")
		.modes.find((mode) => mode.playlistId === playlistId)
		?.boards.find((entry) => entry.stat === stat)?.rows;
}

describe("mode records", () => {
	test("no rows: no mode at all", () => {
		expect(foldModeRecords([], "week")).toEqual({ modes: [], span: "week" });
	});

	test("missions and Gauntlet are not modes here", () => {
		const rows = [
			row({ playlistId: "missions", robots: 40 }),
			row({ playlistId: "gauntlet", robots: 40 }),
		];
		expect(foldModeRecords(rows, "all").modes).toEqual([]);
	});

	test("a merc board keeps each merc once, at their best, best first", () => {
		const rows = [
			row({ robots: 12, steamId: "a" }),
			row({ robots: 30, steamId: "a" }),
			row({ robots: 20, steamId: "b" }),
			row({ robots: 0, steamId: "c" }),
		];
		const robots = board(rows, "raid", "robots");
		expect(robots?.map((entry) => [entry.key, entry.value])).toEqual([
			["a", 30],
			["b", 20],
		]);
	});

	test("a tie goes to whoever got there first", () => {
		const rows = [
			row({ damage: 500, steamId: "late", syncedAt: "2026-12-02T00:00:00Z" }),
			row({ damage: 500, steamId: "early", syncedAt: "2026-12-01T00:00:00Z" }),
		];
		expect(board(rows, "raid", "damage")?.map((entry) => entry.key)).toEqual([
			"early",
			"late",
		]);
	});

	test("a merc board stops at the limit", () => {
		const rows = Array.from({ length: MODE_RECORD_LIMIT + 5 }, (_, index) =>
			row({ robots: index + 1 })
		);
		expect(board(rows, "raid", "robots")).toHaveLength(MODE_RECORD_LIMIT);
	});

	test("the clear board: the fastest cleared run on each map, with its squad", () => {
		const rows = [
			row({
				completed: true,
				durationSeconds: 400,
				runId: "slow",
				steamId: "a",
			}),
			row({
				completed: true,
				durationSeconds: 300,
				runId: "fast",
				steamId: "b",
			}),
			row({
				completed: true,
				durationSeconds: 310,
				runId: "fast",
				steamId: "c",
			}),
			row({
				completed: false,
				durationSeconds: 100,
				runId: "lost",
				steamId: "d",
			}),
			row({
				completed: true,
				durationSeconds: 600,
				map: "mvm_bigrock",
				runId: "rock",
				steamId: "e",
			}),
		];
		const clears = board(rows, "raid", "clear");
		expect(
			clears?.map((entry) => [
				entry.map,
				entry.value,
				entry.squad.map((merc) => merc.steamId),
			])
		).toEqual([
			["mvm_bigrock", 600, ["e"]],
			["mvm_decoy", 310, ["b", "c"]],
		]);
	});

	test("a won Raid is a clear with the squad's run and time, not the session's", () => {
		const win = { runId: "mvm_decoy-1", seconds: 310 };
		const won = (steamId: string, durationSeconds: number) =>
			row({
				completed: false,
				durationSeconds,
				objectiveWin: win,
				runId: `session-${steamId}`,
				steamId,
			});
		const rows = [
			won("a", 700),
			won("b", 420),
			// There at the end only: their own session, no win.
			row({ completed: false, durationSeconds: 60, steamId: "c" }),
		];
		expect(
			board(rows, "raid", "clear")?.map((entry) => [
				entry.key,
				entry.value,
				entry.squad.map((merc) => merc.steamId),
			])
		).toEqual([["fra-1:mvm_decoy-1", 310, ["a", "b"]]]);
	});

	test("Invasion keeps a robots board; Expeditions keep survival records", () => {
		const rows = [
			row({ damage: 900, playlistId: "invasion", robots: 9 }),
			row({
				durationSeconds: 1800,
				playlistId: "expeditions",
				robots: 140,
				wave: 12,
			}),
		];
		const answer = foldModeRecords(rows, "all");
		expect(
			answer.modes.map((mode) => [
				mode.playlistId,
				mode.boards.map((entry) => entry.stat),
			])
		).toEqual([
			["invasion", ["robots", "damage"]],
			["expeditions", ["survived", "waves", "robots"]],
		]);
	});

	test("modes come in playlist order", () => {
		const rows = [
			row({ playlistId: "escort", robots: 1 }),
			row({ playlistId: "blitz", robots: 1 }),
			row({ playlistId: "raid", robots: 1 }),
		];
		expect(
			foldModeRecords(rows, "all").modes.map((mode) => mode.playlistId)
		).toEqual(["blitz", "raid", "escort"]);
	});

	test("values read as a time or a count", () => {
		expect(formatModeRecordValue("clear", 75)).toBe("1:15");
		expect(formatModeRecordValue("survived", 3725)).toBe("1:02:05");
		expect(formatModeRecordValue("robots", 1)).toBe("1 robot");
		expect(formatModeRecordValue("robots", 1234)).toBe("1,234 robots");
		expect(formatModeRecordValue("waves", 12)).toBe("12 waves");
	});

	test("the gate's sources hold one filter per stat, and one for won objectives", () => {
		const sources = modeRecordSources();
		expect(sources).toHaveLength(6);
		expect(sources).toContainEqual({
			"objectiveWin.seconds": { $gt: 0 },
			playlistId: { $in: ["raid", "escort"] },
		});
		expect(sources).toContainEqual({
			completed: true,
			durationSeconds: { $gt: 0 },
			playlistId: { $in: ["blitz", "elite", "raid", "escort", "invasion"] },
		});
		expect(sources).toContainEqual({
			playlistId: { $in: ["expeditions"] },
			wave: { $gt: 0 },
		});
	});

	test("parse keeps a good answer and drops what is malformed", () => {
		const good = foldModeRecords([row({ robots: 5 })], "week");
		expect(parseModeRecords(JSON.parse(JSON.stringify(good)))).toEqual(good);
		expect(parseModeRecords(null)).toBeNull();
		expect(
			parseModeRecords({
				modes: [
					{ boards: [], playlistId: "raid" },
					{
						boards: [{ rows: [{ key: 1 }], stat: "robots" }],
						playlistId: "blitz",
					},
					{ boards: [{ rows: [], stat: "robots" }], playlistId: "missions" },
					{
						boards: [{ rows: [{ key: "a", map: "m" }], stat: "waves" }],
						playlistId: "raid",
					},
				],
				span: "nope",
			})
		).toEqual({ modes: [], span: "all" });
	});
});
