import { describe, expect, test } from "bun:test";

import {
	foldGauntletRuns,
	gauntletPerkNote,
	gauntletPickBuild,
	gauntletPickMission,
	gauntletPickOffer,
	parseGauntletBoard,
	parseRunPick,
} from "../src/index";

describe("Gauntlet picks on the MOTD page", () => {
	test("a perk id becomes the page's offer, with its stacking note", () => {
		expect(gauntletPickOffer("rapid_fire", 1)).toEqual({
			icon: "upgrade_attackspeed",
			id: "rapid_fire",
			lines: [
				{ kind: "up", text: "+10% fire rate" },
				{ kind: "note", text: "Stacks up to 2 times" },
			],
			name: "Rapid Fire",
			quality: "strange",
			stacks: 1,
		});
		expect(gauntletPickOffer("phoenix", 0)?.lines.at(-1)).toEqual({
			kind: "note",
			text: "Once per run",
		});
		expect(gauntletPickOffer("nope", 0)).toBeNull();
		expect(gauntletPerkNote({ maxLevel: 3 })).toBe("Stacks up to 3 times");
	});

	test("the build lists held perks in catalog order", () => {
		expect(
			gauntletPickBuild({ glass_cannon: 1, quick_hands: 2, steady_aim: 0 }).map(
				(entry) => [entry.id, entry.stacks]
			)
		).toEqual([
			["quick_hands", 2],
			["glass_cannon", 1],
		]);
		expect(gauntletPickMission("Decoy")).toBe("Gauntlet · Decoy");
	});

	test("the page's parser reads what the helpers build", () => {
		const offers = ["quick_hands", "giant_slayer", "phoenix"].map((id) =>
			gauntletPickOffer(id, 0)
		);
		const pick = parseRunPick({
			build: gauntletPickBuild({ quick_hands: 1 }),
			chosen: null,
			expiresAt: "2026-12-02T12:00:40.000Z",
			mission: gauntletPickMission("Decoy"),
			offers,
			pickId: "p1",
			round: 2,
			serverTime: "2026-12-02T12:00:00.000Z",
			squad: [],
			wave: 2,
		});
		expect(pick?.offers.map((offer) => offer.id)).toEqual([
			"quick_hands",
			"giant_slayer",
			"phoenix",
		]);
		expect(pick?.offers[2]?.quality).toBe("unusual");
		expect(pick?.build[0]?.stacks).toBe(1);
		expect(pick?.serverTime).toBe("2026-12-02T12:00:00.000Z");
	});
});

describe("Gauntlet board", () => {
	const row = (
		runId: string,
		steamId: string,
		depth: number,
		at: string,
		extra = {}
	) => ({
		classId: "soldier",
		depth,
		displayName: `Merc ${steamId}`,
		durationSeconds: depth * 60,
		map: "mvm_decoy",
		runId,
		serverId: "s1",
		steamId,
		syncedAt: new Date(at),
		...extra,
	});

	test("folds merc rows into runs, deepest first, earliest first on a tie", () => {
		const runs = foldGauntletRuns([
			row("a", "1", 12, "2026-12-02T10:00:00Z"),
			row("a", "2", 9, "2026-12-02T09:00:00Z"),
			row("b", "3", 17, "2026-12-02T11:00:00Z"),
			row("c", "4", 12, "2026-12-02T08:00:00Z"),
			row("d", "5", 0, "2026-12-02T08:00:00Z"),
		]);
		expect(runs.map((run) => [run.key, run.depth, run.stars])).toEqual([
			["s1:b", 17, 3],
			["s1:c", 12, 2],
			["s1:a", 12, 2],
		]);
		expect(runs[2]?.squad.map((merc) => merc.steamId)).toEqual(["1", "2"]);
		expect(runs[2]?.at).toBe("2026-12-02T10:00:00.000Z");
		expect(runs[2]?.seconds).toBe(720);
		expect(
			foldGauntletRuns([row("a", "1", 3, "2026-12-02T10:00:00Z")], 0)
		).toEqual([]);
	});

	test("a tie goes to the run that got there first, not to the one that ended first", () => {
		const at = (time: string) => ({
			depthAt: new Date(`2026-12-02T${time}:00Z`),
		});
		const runs = foldGauntletRuns([
			row("late", "1", 12, "2026-12-02T10:00:00Z", at("09:50")),
			row("early", "2", 12, "2026-12-02T11:00:00Z", at("09:30")),
			row("early", "3", 12, "2026-12-02T11:00:00Z", at("09:31")),
			// Left at a lower depth: their time says nothing about the run's.
			row("late", "4", 3, "2026-12-02T09:00:00Z", at("08:00")),
		]);
		expect(runs.map((run) => run.key)).toEqual(["s1:early", "s1:late"]);
		expect(runs[0]).not.toHaveProperty("depthAt");
	});

	test("names a merc without a display name, and parses the answer", () => {
		const [run] = foldGauntletRuns([
			row("a", "76561198000000042", 5, "2026-12-02T10:00:00Z", {
				displayName: "",
			}),
		]);
		expect(run?.squad[0]?.displayName).toBe("Merc 0042");
		const parsed = parseGauntletBoard(
			JSON.parse(
				JSON.stringify({
					allTime: [run, { bad: 1 }],
					dayKey: "2026-12-02",
					today: "x",
				})
			)
		);
		expect(parsed?.allTime).toHaveLength(1);
		expect(parsed?.today).toEqual([]);
		expect(parseGauntletBoard({})).toBeNull();
	});
});
