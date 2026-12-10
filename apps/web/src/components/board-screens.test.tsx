import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import { NO_LEVEL_PICKS, type PortalSnapshot } from "@renown/game-data";

import { answer, only } from "./board-answers-fake";
import type * as EntitiesModule from "./board-entities-store";
import {
	EMPTY_WORDS,
	fakeBoardScreens,
	forgetScreens,
	MERC_ROW,
	ONE_MAP,
	RUN,
	render,
	SNAPSHOT,
	withBoards,
} from "./board-screens-fakes";
import type * as LevelsModule from "./portal/level-boards";
import type * as LeaderboardsModule from "./portal/stats-leaderboards";
import type * as SideModule from "./portal/stats-side";
import type * as StatsModule from "./portal/stats-view";
import type * as StoreModule from "./records-gate-store";

// Every kind of board on the Stats screen, zero rows and one row (owner, 8
// Dec 2026): with none, no heading, no rule, no empty text and no picker;
// with one, the board as it is, and a picker with one option gives way.
// Example data only. The Records boards are in board-records-screens.test.tsx.

let store: typeof StoreModule;
let entities: typeof EntitiesModule;
let Boards: typeof LeaderboardsModule.StatsBoards;
let Side: typeof SideModule.StatsSide;
let Stats: typeof StatsModule.StatsView;
let movedToRecords: typeof StatsModule.movedToRecords;
let levels: typeof LevelsModule;

beforeAll(async () => {
	await fakeBoardScreens(mock);
	store = await import("./records-gate-store");
	entities = await import("./board-entities-store");
	({ StatsBoards: Boards } = await import("./portal/stats-leaderboards"));
	({ StatsSide: Side } = await import("./portal/stats-side"));
	({ movedToRecords, StatsView: Stats } = await import("./portal/stats-view"));
	levels = await import("./portal/level-boards");
});

afterEach(forgetScreens);

describe("Stats > Leaderboards", () => {
	const empty = withBoards({ career: [], mission: [], season: [], wave: [] });

	test("zero rows: nothing, every kind open or not", () => {
		expect(render(<Boards snapshot={empty} />)).toBe(
			'<div class="sv-cols sv-fixed"></div>'
		);
		answer(store.gateRead, only("leaderboards", "servers", "runs"));
		expect(render(<Boards snapshot={empty} />)).toBe(
			'<div class="sv-cols sv-fixed"></div>'
		);
	});

	test("one row of one leaderboard: that board, no picker, its name", () => {
		answer(store.gateRead, only("leaderboards"));
		const html = render(
			<Boards
				snapshot={withBoards({ ...empty.leaderboards, career: [MERC_ROW] })}
			/>
		);
		expect(html).toContain("Merc One");
		expect(html).toContain("Career level");
		expect(html).not.toContain('aria-label="Boards"');
		expect(html).not.toMatch(EMPTY_WORDS);
	});

	test("two leaderboards with rows: the picker lists those two", () => {
		answer(store.gateRead, only("leaderboards"));
		const html = render(
			<Boards
				snapshot={withBoards({ career: [MERC_ROW], season: [MERC_ROW] })}
			/>
		);
		expect(html).toContain('aria-label="Boards"');
		expect(html).toContain(">Season<");
		expect(html).toContain(">Career level<");
		expect(html).not.toContain("Fastest Mission");
		expect(html).not.toContain("Deepest Expedition");
	});

	test("the level boards join the picker only with rows", () => {
		answer(store.gateRead, only("leaderboards", "levels", "weapons"));
		const snapshot = withBoards({ career: [MERC_ROW] });
		expect(render(<Boards snapshot={snapshot} />)).not.toContain("Class level");
		answer(entities.levelPicksRead, { ...NO_LEVEL_PICKS, class: ["pyro"] });
		const html = render(<Boards snapshot={snapshot} />);
		expect(html).toContain("Class level");
		expect(html).not.toContain("All classes");
		expect(html).not.toContain("Weapon level");
		expect(html).not.toContain("Quartermaster");
	});

	test("the level picks: every class and weapon with rows, none without", () => {
		const route = levels.routeWithRows(
			{ ...NO_LEVEL_PICKS, class: ["soldier"] },
			{ classId: "scout", scope: "class", weaponId: null }
		);
		expect(route?.classId).toBe("soldier");
		expect(
			levels.routeWithRows(NO_LEVEL_PICKS, {
				classId: "scout",
				scope: "class",
				weaponId: null,
			})
		).toBeNull();
		expect(
			levels.routeWithRows(NO_LEVEL_PICKS, {
				classId: "scout",
				scope: "classes",
				weaponId: null,
			})
		).toBeNull();
	});
});

describe("Right now and Latest runs", () => {
	test("each only with rows of its own kind", () => {
		const live = withBoards(
			{},
			{
				activity: [
					{
						connectAddress: null,
						id: "s1",
						label: "SG 1",
						mapId: "mvm_mannworks",
						maxPlayers: 6,
						members: [],
						mission: "x",
						mode: "rift",
						players: 2,
						status: "live",
					} as unknown as PortalSnapshot["activity"][number],
				],
				recentRuns: [RUN],
			}
		);
		expect(render(<Side snapshot={live} />)).toBe("");
		answer(store.gateRead, only("servers"));
		const servers = render(<Side snapshot={live} />);
		expect(servers).toContain("Right now");
		expect(servers).not.toContain("Latest runs");
		answer(store.gateRead, only("runs"));
		const runs = render(<Side snapshot={live} />);
		expect(runs).toContain("Latest runs");
		expect(runs).not.toContain("Right now");
		answer(store.gateRead, only("servers", "runs"));
		expect(render(<Side snapshot={withBoards({})} />)).toBe("");
	});
});

describe("the Stats sub-tabs", () => {
	const screens = {
		achievements: <p>coins</p>,
		boards: <p>boards</p>,
		classes: <p>classes</p>,
		mvm: <p>mvm</p>,
	};

	test("zero rows: no tab and no screen", () => {
		expect(
			render(<Stats authenticated={false} snapshot={SNAPSHOT} {...screens} />)
		).toBe("");
	});

	test("one kind: its tabs only, the first open screen", () => {
		answer(store.gateRead, only("levels"));
		const html = render(
			<Stats authenticated={false} snapshot={SNAPSHOT} {...screens} />
		);
		expect(html).toContain(">Classes and weapons<");
		expect(html).toContain(">Achievements<");
		expect(html).not.toContain(">Leaderboards<");
		expect(html).not.toContain(">Activity<");
		expect(html).not.toContain(">MvM stats<");
		expect(html).toContain("<p>coins</p>");
	});

	test("MvM stats alone: their tab and Achievements, their screen first", () => {
		answer(store.gateRead, only("mvmStats"));
		const html = render(
			<Stats authenticated={false} snapshot={SNAPSHOT} {...screens} />
		);
		expect(html).toContain(">MvM stats<");
		expect(html).toContain(">Achievements<");
		expect(html).not.toContain(">Leaderboards<");
		expect(html).not.toContain(">Classes and weapons<");
		expect(html).toContain("<p>mvm</p>");
		expect(html).not.toContain("<p>coins</p>");
	});

	test("time trials and map runs alone open no Stats tab: they live on Records", () => {
		for (const kind of ["timer", "timerFeed", "gauntlet"] as const) {
			answer(store.gateRead, only(kind));
			expect(
				render(<Stats authenticated={false} snapshot={SNAPSHOT} {...screens} />)
			).toBe("");
		}
		answer(store.gateRead, only("runs"));
		answer(entities.mapsRead, ONE_MAP);
		const html = render(
			<Stats authenticated={false} snapshot={SNAPSHOT} {...screens} />
		);
		expect(html).not.toContain(">Time trials<");
		expect(html).not.toContain(">Maps<");
	});

	test("an old Stats hash for the time trials or maps names its Records page", () => {
		expect(movedToRecords("#records")).toBe("/records");
		expect(movedToRecords("#maps")).toBe("/records/map");
		expect(movedToRecords("#classes")).toBeNull();
		expect(movedToRecords("")).toBeNull();
	});

	test("the boards tab says Leaderboards only while one has rows", () => {
		answer(store.gateRead, only("runs"));
		const runs = render(
			<Stats
				authenticated={false}
				snapshot={withBoards({}, { recentRuns: [RUN] })}
				{...screens}
			/>
		);
		expect(runs).toContain(">Activity<");
		expect(runs).not.toContain(">Leaderboards<");
		answer(store.gateRead, only("leaderboards", "runs"));
		const ranked = render(
			<Stats
				authenticated={false}
				snapshot={withBoards({ career: [MERC_ROW] }, { recentRuns: [RUN] })}
				{...screens}
			/>
		);
		expect(ranked).toContain(">Leaderboards<");
		expect(ranked).not.toContain(">Activity<");
	});
});
