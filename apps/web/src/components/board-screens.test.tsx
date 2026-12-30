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
	SEASON,
	withBoards,
} from "./board-screens-fakes";
import type * as LevelsModule from "./portal/level-boards";
import type * as HubModule from "./portal/records-view";
import type * as LeaderboardsModule from "./portal/stats-leaderboards";
import type * as SideModule from "./portal/stats-side";
import type * as StoreModule from "./records-gate-store";

// Every kind of board that was on the Stats screen (Records views since 12
// Dec 2026), zero rows and one row (owner, 8 Dec 2026): with none, no heading, no rule, no empty text and no picker;
// with one, the board as it is, and a picker with one option gives way.
// Example data only. The Records boards are in board-records-screens.test.tsx.

let store: typeof StoreModule;
let entities: typeof EntitiesModule;
let Boards: typeof LeaderboardsModule.StatsBoards;
let Side: typeof SideModule.StatsSide;
let Hub: typeof HubModule.RecordsView;
let levels: typeof LevelsModule;

beforeAll(async () => {
	await fakeBoardScreens(mock);
	store = await import("./records-gate-store");
	entities = await import("./board-entities-store");
	({ StatsBoards: Boards } = await import("./portal/stats-leaderboards"));
	({ StatsSide: Side } = await import("./portal/stats-side"));
	({ RecordsView: Hub } = await import("./portal/records-view"));
	levels = await import("./portal/level-boards");
});

afterEach(forgetScreens);

describe("Stats > Leaderboards", () => {
	const empty = withBoards({ career: [], mission: [], season: [], wave: [] });

	test("zero rows: nothing, every kind open or not", () => {
		expect(render(<Boards mySteamId={null} snapshot={empty} />)).toBe(
			'<div class="sv-cols sv-fixed"></div>'
		);
		answer(store.gateRead, only("leaderboards", "servers", "runs"));
		expect(render(<Boards mySteamId={null} snapshot={empty} />)).toBe(
			'<div class="sv-cols sv-fixed"></div>'
		);
	});

	test("one row of one leaderboard: that board, no picker, its name", () => {
		answer(store.gateRead, only("leaderboards"));
		const html = render(
			<Boards
				mySteamId={null}
				snapshot={withBoards({ ...empty.leaderboards, career: [MERC_ROW] })}
			/>
		);
		expect(html).toContain("Merc One");
		expect(html).toContain("Career level");
		expect(html).not.toContain('aria-label="Boards"');
		expect(html).not.toMatch(EMPTY_WORDS);
	});

	test("a clear time names its map on every row, not on the podium only", () => {
		answer(store.gateRead, only("leaderboards"));
		const rows = [1, 2, 3, 4].map((rank) => ({
			...MERC_ROW,
			displayName: `Merc ${rank}`,
			mapId: rank === 4 ? "mvm_mannworks" : "mvm_decoy",
			rank,
			steamId: `7656119800000000${rank}`,
			unit: "seconds",
			value: 600 + rank,
		}));
		const html = render(
			<Boards
				mySteamId="76561198000000004"
				snapshot={withBoards({ ...empty.leaderboards, mission: rows })}
			/>
		);
		// The fourth row, and the same merc's own row under the list.
		expect(html.match(/<small>Mannworks<\/small>/g)).toHaveLength(2);
	});

	test("two leaderboards with rows: the picker lists those two", () => {
		answer(store.gateRead, only("leaderboards"));
		const html = render(
			<Boards
				mySteamId={null}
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
		const boards = () =>
			render(<Boards mySteamId={null} snapshot={snapshot} />);
		expect(boards()).not.toContain("Class level");
		answer(entities.levelPicksRead, { ...NO_LEVEL_PICKS, class: ["pyro"] });
		const html = boards();
		expect(html).toContain("Class level");
		expect(html).not.toContain("All classes");
		expect(html).not.toContain("Weapon level");
		expect(html).not.toContain("Quartermaster");
	});

	test("your own row is found by Steam id, never by name", () => {
		answer(store.gateRead, only("leaderboards"));
		const mine = "76561198000000001";
		const { profile } = withBoards({});
		const boards = (row: { displayName: string; steamId?: string }) =>
			render(
				<Boards
					mySteamId={mine}
					snapshot={withBoards(
						{ career: [{ ...MERC_ROW, ...row }] },
						{ profile: { ...profile, displayName: "Merc One" } }
					)}
				/>
			);
		const own = 'class="sv-mine"';
		expect(boards({ displayName: "Old Name", steamId: mine })).toContain(own);
		expect(
			boards({ displayName: "Merc One", steamId: "76561198000000002" })
		).not.toContain(own);
		expect(boards({ displayName: "Merc One" })).not.toContain(own);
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

/** The hub's navigation, which a static render never calls. */
const stay = () => undefined;

describe("the old Stats sub-tabs, views of the Records hub now", () => {
	const stats = {
		achievements: <p>coins</p>,
		classes: <p>classes</p>,
		leaderboards: <p>boards</p>,
		mvm: <p>mvm</p>,
	};
	const hub = (
		snapshot: PortalSnapshot = withBoards({}),
		location = "/records"
	) =>
		render(
			<Hub
				authenticated={false}
				location={location}
				mySteamId={null}
				now={0}
				onNavigate={stay}
				season={SEASON}
				snapshot={snapshot}
				stats={stats}
			/>
		);

	test("zero rows: the wall of maps alone, no picker, none of them", () => {
		const html = hub();
		expect(html).toContain('data-testid="maps-wall"');
		expect(html).not.toContain('role="tab"');
		expect(html).not.toContain("<p>");
	});

	test("one kind: its views only, the first open screen", () => {
		answer(store.gateRead, only("levels"));
		// Records opens on the wall of maps, always first after Missions.
		expect(hub()).toContain('data-testid="maps-wall"');
		const html = hub(withBoards({}), "/records?view=achievements");
		expect(html).toContain(">Maps<");
		expect(html).toContain(">Classes and weapons<");
		expect(html).toContain(">Achievements<");
		expect(html).not.toContain(">Leaderboards<");
		expect(html).not.toContain(">Activity<");
		expect(html).not.toContain(">MvM stats<");
		expect(html).toContain("<p>coins</p>");
	});

	test("MvM stats alone: their view and Achievements, their screen first", () => {
		answer(store.gateRead, only("mvmStats"));
		const html = hub(withBoards({}), "/records?view=mvm");
		expect(html).toContain(">MvM stats<");
		expect(html).toContain(">Achievements<");
		expect(html).not.toContain(">Leaderboards<");
		expect(html).not.toContain(">Classes and weapons<");
		expect(html).toContain("<p>mvm</p>");
		expect(html).not.toContain("<p>coins</p>");
	});

	test("time trials alone open none of them", () => {
		for (const kind of ["timer", "timerFeed", "gauntlet"] as const) {
			answer(store.gateRead, only(kind));
			const html = hub();
			expect(html).not.toContain(">Achievements<");
			expect(html).not.toContain("<p>");
		}
	});

	test("map runs alone: the wall, and Leaderboards only with a run to list", () => {
		answer(store.gateRead, only("runs"));
		answer(entities.mapsRead, ONE_MAP);
		const wall = hub();
		expect(wall).toContain('href="/records/map/mvm_mannworks"');
		expect(wall).not.toContain(">Activity<");
		expect(wall).not.toContain(">Achievements<");
	});

	test("Leaderboards says so only while one has rows", () => {
		answer(store.gateRead, only("runs"));
		const runs = hub(
			withBoards({}, { recentRuns: [RUN] }),
			"/records?view=leaderboards"
		);
		expect(runs).toContain(">Activity<");
		expect(runs).not.toContain(">Leaderboards<");
		expect(runs).toContain("<p>boards</p>");
		answer(store.gateRead, only("leaderboards", "runs"));
		const ranked = hub(
			withBoards({ career: [MERC_ROW] }, { recentRuns: [RUN] }),
			"/records?view=leaderboards"
		);
		expect(ranked).toContain(">Leaderboards<");
		expect(ranked).not.toContain(">Activity<");
	});
});
