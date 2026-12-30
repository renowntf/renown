import { describe, expect, test } from "bun:test";

import { type BoardKinds, NO_BOARD_KINDS } from "./board-kinds";
import { type BoardsKnown, boardPathOpen, boardShown } from "./board-open";

// A way in (link, tab, list line) to a board page shows only while that page
// is open: its kinds have rows and the mission or merc it names does. The
// maps are game data: the hub, the wall and every map with a mission stand.

const MERC = "76561198000000001";

const NOTHING: BoardsKnown = {
	index: null,
	kinds: NO_BOARD_KINDS,
	levels: null,
	mercs: new Set(),
};

function known(kinds: Partial<BoardKinds>, more: Partial<BoardsKnown> = {}) {
	return { ...NOTHING, kinds: { ...NO_BOARD_KINDS, ...kinds }, ...more };
}

const ONE_TIME: BoardsKnown["index"] = {
	missions: [
		{
			finishers: 1,
			mapId: "mvm_mannworks",
			missionId: "mvm_mannworks_adv",
			record: {
				finishedAt: "2026-12-08T00:00:00.000Z",
				gapMs: 0,
				place: 1,
				points: 100,
				runId: "srv:r1",
				splitsMs: [1000],
				squad: [],
				timeMs: 1000,
			},
			seasonRecord: null,
			title: "Mannworks",
			track: "mission",
			waves: 6,
			you: null,
		},
	],
	seasonId: "s1",
};

describe("ways in to the board pages", () => {
	test("zero rows: no way in to any board page, the maps aside", () => {
		for (const href of [
			"/records?view=ranking",
			"/records?view=leaderboards",
			"/records/map/mvm_no_such_map",
			"/records/mvm_mannworks_adv",
			`/records/player/${MERC}`,
			"/records/run/srv%3Ar1",
			"/records/no/such/page",
		]) {
			expect([href, boardPathOpen(href, NOTHING)]).toEqual([href, false]);
		}
	});

	test("other addresses are always ways in", () => {
		for (const href of [
			"/",
			"/play",
			"/contracts",
			"/docs/stats",
			// No board page since 12 Dec 2026: it opens the merc's own page.
			"/stats",
			"/stats#achievements",
		]) {
			expect(boardPathOpen(href, NOTHING)).toBe(true);
		}
	});

	test("the maps stand with zero rows: the hub, the wall, every map with a mission", () => {
		for (const href of [
			"/records",
			"/records?view=maps",
			"/records/map",
			"/records/map/mvm_mannworks",
			"/records/map/mvm_decoy",
		]) {
			expect([href, boardPathOpen(href, NOTHING)]).toEqual([href, true]);
		}
		// A map with nothing to play has no profile.
		expect(boardPathOpen("/records/map/ctf_2fort_nothing", NOTHING)).toBe(
			false
		);
	});

	test("one time opens that mission, its run and its merc", () => {
		const timer = known(
			{ timer: true },
			{ index: ONE_TIME, mercs: new Set([MERC]) }
		);
		expect(boardPathOpen("/records/mvm_mannworks_adv", timer)).toBe(true);
		// A link to one track: only while that track has a time.
		expect(boardPathOpen("/records/mvm_mannworks_adv?track=blitz", timer)).toBe(
			false
		);
		expect(boardPathOpen("/records/mvm_decoy_adv", timer)).toBe(false);
		expect(boardPathOpen(`/records/player/${MERC}`, timer)).toBe(true);
		expect(boardPathOpen("/records/player/76561198000000002", timer)).toBe(
			false
		);
		expect(boardPathOpen("/records/run/srv%3Ar1", timer)).toBe(true);
		expect(boardPathOpen("/records", timer)).toBe(true);
		expect(boardPathOpen("/records/map", timer)).toBe(true);
	});

	test("MvM stats alone open the hub and its MvM view only", () => {
		const stats = known({ mvmStats: true });
		expect(boardPathOpen("/records", stats)).toBe(true);
		expect(boardPathOpen("/records?view=mvm", stats)).toBe(true);
		expect(boardPathOpen("/records?view=leaderboards", stats)).toBe(false);
		expect(
			boardPathOpen("/records?view=leaderboards&board=class&class=pyro", stats)
		).toBe(false);
		expect(boardPathOpen("/records/map", stats)).toBe(true);
		// Zero rows: the MvM view is closed too.
		expect(boardPathOpen("/records?view=mvm", NOTHING)).toBe(false);
	});

	test("a merc's own page opens for a merc the API knows, rows or none", () => {
		const mercs = known({}, { mercs: new Set([MERC]) });
		expect(boardPathOpen(`/records/player/${MERC}`, mercs)).toBe(true);
		expect(boardPathOpen("/records/player/76561198000000002", mercs)).toBe(
			false
		);
		expect(boardPathOpen("/records?view=leaderboards", mercs)).toBe(false);
	});

	test("a hub view opens with its own kind only", () => {
		const feed = known({ timerFeed: true });
		expect(boardPathOpen("/records", feed)).toBe(true);
		expect(boardPathOpen("/records?view=recent", feed)).toBe(true);
		expect(boardPathOpen("/records?view=ranking", feed)).toBe(false);
		expect(boardPathOpen("/records?view=gauntlet", feed)).toBe(false);
		expect(boardPathOpen("/records?view=nonsense", feed)).toBe(false);
		const gauntlet = known({ gauntlet: true });
		expect(boardPathOpen("/records?view=gauntlet", gauntlet)).toBe(true);
		expect(boardPathOpen("/records?view=recent", gauntlet)).toBe(false);
	});

	test("the season ranking opens with a season time only", () => {
		const timer = known({ timer: true }, { index: ONE_TIME });
		expect(boardPathOpen("/records?view=ranking", timer)).toBe(true);
		expect(boardPathOpen("/records?view=ranking&period=all", timer)).toBe(true);
		expect(boardPathOpen("/records?view=ranking&period=s1", timer)).toBe(false);
		const mission = ONE_TIME?.missions[0];
		const season = known(
			{ timer: true },
			{
				index: {
					missions: mission
						? [{ ...mission, seasonRecord: mission.record }]
						: [],
					seasonId: "s1",
				},
			}
		);
		expect(boardPathOpen("/records?view=ranking&period=s1", season)).toBe(true);
	});

	test("the leaderboards open with the old Stats kinds", () => {
		const runs = known({ runs: true });
		expect(boardPathOpen("/records?view=leaderboards", runs)).toBe(true);
		expect(boardPathOpen("/records?view=maps", runs)).toBe(true);
		expect(boardPathOpen("/records?view=mvm", runs)).toBe(false);
		const levels = known({ levels: true });
		expect(boardPathOpen("/records?view=leaderboards", levels)).toBe(true);
		for (const kind of ["timer", "timerFeed", "gauntlet"] as const) {
			expect(
				boardPathOpen("/records?view=leaderboards", known({ [kind]: true }))
			).toBe(false);
		}
	});

	test("a leaderboard's own address opens with the leaderboards", () => {
		const ranked = known({ leaderboards: true });
		const runs = known({ runs: true });
		for (const board of ["season", "career", "mission", "wave"]) {
			const href = `/records?view=leaderboards&board=${board}`;
			expect([href, boardPathOpen(href, ranked)]).toEqual([href, true]);
			expect([href, boardPathOpen(href, runs)]).toEqual([href, false]);
		}
		expect(
			boardPathOpen("/records?view=leaderboards&board=nonsense", ranked)
		).toBe(false);
	});

	test("a level board opens with rows on it", () => {
		const levels = {
			class: ["pyro"],
			classes: true,
			quartermaster: ["soldier"],
			weapon: ["tf_weapon_flamethrower"],
		};
		const both = known({ levels: true, weapons: true }, { levels });
		expect(
			boardPathOpen("/records?view=leaderboards&board=class&class=pyro", both)
		).toBe(true);
		expect(
			boardPathOpen("/records?view=leaderboards&board=class&class=scout", both)
		).toBe(false);
		expect(
			boardPathOpen("/records?view=leaderboards&board=classes", both)
		).toBe(true);
		expect(
			boardPathOpen(
				"/records?view=leaderboards&board=weapon&class=pyro&weapon=tf_weapon_flamethrower",
				both
			)
		).toBe(true);
		expect(
			boardPathOpen(
				"/records?view=leaderboards&board=weapon&class=pyro&weapon=other",
				both
			)
		).toBe(false);
		expect(
			boardPathOpen(
				"/records?view=leaderboards&board=quartermaster&class=soldier",
				both
			)
		).toBe(true);
		expect(
			boardPathOpen("/records?view=leaderboards&board=nonsense", both)
		).toBe(false);
		// The weapon kind closed: weapon boards close with it.
		const classOnly = known({ levels: true }, { levels });
		expect(
			boardPathOpen(
				"/records?view=leaderboards&board=class&class=pyro",
				classOnly
			)
		).toBe(true);
		expect(
			boardPathOpen(
				"/records?view=leaderboards&board=quartermaster&class=soldier",
				classOnly
			)
		).toBe(false);
		// Unknown picks: no level board.
		expect(
			boardPathOpen(
				"/records?view=leaderboards&board=classes",
				known({ levels: true })
			)
		).toBe(false);
	});
});

describe("a board shows", () => {
	test("only with its kind open and rows of its own", () => {
		const open = { ...NO_BOARD_KINDS, runs: true };
		expect(boardShown(open, "runs", [1])).toBe(true);
		expect(boardShown(open, "runs", 2)).toBe(true);
		expect(boardShown(open, "runs", [])).toBe(false);
		expect(boardShown(open, "runs", 0)).toBe(false);
		expect(boardShown(open, "runs", null)).toBe(false);
		expect(boardShown(open, "runs", undefined)).toBe(false);
		expect(boardShown(NO_BOARD_KINDS, "runs", [1])).toBe(false);
		expect(boardShown(open, "timer", [1])).toBe(false);
	});
});
