import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import type { TimerBoardRow } from "@renown/game-data";

import { answer, only } from "./board-answers-fake";
import type * as EntitiesModule from "./board-entities-store";
import {
	BOARD_ROW,
	DEEP,
	EMPTY_WORDS,
	FEED,
	fakeBoardScreens,
	forgetScreens,
	gauntletRuns,
	HUB,
	ONE_MAP,
	RANK_ROW,
	render,
	SEASON,
	SHARED,
	TIMED,
	timer,
	withBoards,
} from "./board-screens-fakes";
import type * as BoardModule from "./portal/records-board";
import type * as BoardRunsModule from "./portal/records-board-runs";
import type * as GauntletModule from "./portal/records-gauntlet";
import type * as MapsModule from "./portal/records-maps";
import type * as HubModule from "./portal/records-view";
import type * as MissionsModule from "./portal/records-view-missions";
import type * as RankingModule from "./portal/records-view-ranking";
import type * as RecentModule from "./portal/records-view-recent";
import type * as StoreModule from "./records-gate-store";

// Every kind of board on the Records screens, zero rows and one row (owner,
// 8 Dec 2026): with none, no heading, no card and no empty text; with one,
// the board as it is, and a picker with one option gives way. Example data
// only. The boards that were on Stats are in board-screens.test.tsx.

let store: typeof StoreModule;
let entities: typeof EntitiesModule;
let Wall: typeof MapsModule.MapsWall;
let Missions: typeof MissionsModule.MissionsIndex;
let Recent: typeof RecentModule.RecentView;
let Top: typeof BoardRunsModule.TopRun;
let Tops: typeof BoardModule.TopTimes;
let Hub: typeof HubModule.RecordsView;
let Ranking: typeof RankingModule.RankingView;
let Gauntlet: typeof GauntletModule.RecordsGauntlet;

beforeAll(async () => {
	await fakeBoardScreens(mock);
	store = await import("./records-gate-store");
	entities = await import("./board-entities-store");
	({ MapsWall: Wall } = await import("./portal/records-maps"));
	({ MissionsIndex: Missions } = await import(
		"./portal/records-view-missions"
	));
	({ RecentView: Recent } = await import("./portal/records-view-recent"));
	({ TopRun: Top } = await import("./portal/records-board-runs"));
	({ TopTimes: Tops } = await import("./portal/records-board"));
	({ RecordsView: Hub } = await import("./portal/records-view"));
	({ RankingView: Ranking } = await import("./portal/records-view-ranking"));
	({ RecordsGauntlet: Gauntlet } = await import("./portal/records-gauntlet"));
});

afterEach(forgetScreens);

/** The hub's navigation, which a static render never calls. */
const stay = () => undefined;

describe("Records boards", () => {
	test("the wall: maps with runs only, nothing with none", () => {
		answer(store.gateRead, only("runs"));
		expect(render(<Wall summaries={[]} />)).toBe("");
		answer(entities.mapsRead, ONE_MAP);
		const html = render(<Wall summaries={[]} />);
		expect(html).toContain('href="/records/map/mvm_mannworks"');
		expect(html).not.toContain("mvm_decoy");
		expect(html).toContain("1 map");
	});

	test("missions: the timed ones, no track picker for one track", () => {
		answer(store.gateRead, only("timer"));
		const html = render(
			<Missions
				index={TIMED}
				mySteamId={null}
				route={HUB}
				shared={SHARED}
				top={null}
			/>
		);
		expect(html).toContain("Mannworks");
		expect(html).not.toContain("Decoy");
		expect(html).toContain("1 board<");
		expect(html).not.toContain('aria-label="Tracks"');
		expect(html).not.toContain("Top mercs");
		expect(html).not.toContain("Latest records");
		expect(html).not.toMatch(EMPTY_WORDS);
	});

	test("missions: the side boards each with rows", () => {
		answer(store.gateRead, only("timer", "timerFeed"));
		timer.set("/recent", [FEED]);
		const html = render(
			<Missions
				index={TIMED}
				mySteamId={null}
				route={HUB}
				shared={SHARED}
				top={{ period: "all", ranked: 1, rows: [RANK_ROW], you: null }}
			/>
		);
		expect(html).toContain("Top mercs");
		expect(html).toContain("Latest records");
	});

	test("recent records: nothing before the first, then the feed", () => {
		answer(store.gateRead, only("timerFeed"));
		expect(render(<Recent limit={30} mySteamId={null} now={0} />)).toBe("");
		timer.set("/recent", [FEED]);
		expect(render(<Recent limit={30} mySteamId={null} now={0} />)).toContain(
			"Recent records"
		);
	});

	test("ranking: nothing before the first, no season pick without a time", () => {
		answer(store.gateRead, only("timer"));
		const view = (
			<Ranking
				mySteamId={null}
				route={{ ...HUB, view: "ranking" }}
				shared={SHARED}
			/>
		);
		expect(render(view)).toBe("");
		timer.set("/ranking", { ranked: 1, rows: [RANK_ROW], you: null });
		const html = render(view);
		expect(html).toContain("Merc One");
		expect(html).not.toContain('aria-label="Period"');
		expect(html).toContain("all time");
	});

	test("Gauntlet: nothing with no run, the week left out when empty", () => {
		answer(store.gateRead, only("gauntlet"));
		expect(render(<Gauntlet mySteamId={null} now={0} />)).toBe("");
		gauntletRuns.value = { allTime: [], today: [] };
		expect(render(<Gauntlet mySteamId={null} now={0} />)).toBe("");
		gauntletRuns.value = { allTime: [DEEP], today: [] };
		const html = render(<Gauntlet mySteamId={null} now={0} />);
		expect(html).toContain("Deepest of all time");
		expect(html).not.toContain("Deepest this week");
		expect(html).not.toMatch(EMPTY_WORDS);
	});

	test("a board's top cards: one per time held, none empty", () => {
		answer(store.gateRead, only("timer"));
		const card = (row: TimerBoardRow | null) =>
			render(<Top kind="season" label="Season" row={row} you={null} />);
		expect(card(null)).toBe("");
		expect(card(BOARD_ROW)).toContain('href="/records/run/srv%3Ar1"');
	});

	test("a board's top times: a card per time held, no section with none", () => {
		const tops = (
			rows: Record<"record" | "season" | "you", TimerBoardRow | null>
		) =>
			render(
				<Tops
					looks={new Map()}
					route={{
						category: "any",
						kind: "board",
						missionId: "mvm_mannworks_adv",
						page: 1,
						period: "all",
						track: "mission",
					}}
					rows={rows}
					season={SEASON}
					seasonId="s1"
					you={null}
				/>
			);
		const none = { record: null, season: null, you: null };
		answer(store.gateRead, only("timer"));
		expect(tops(none)).toBe("");
		const html = tops({ ...none, record: BOARD_ROW });
		expect(html).toContain("World record");
		expect(html.match(/data-kind=/g)).toHaveLength(1);
		expect(html).not.toContain("Your best");
	});

	test("the hub: one view, no view picker; two, both", () => {
		const hub = () =>
			render(
				<Hub
					authenticated={false}
					location="/records"
					mySteamId={null}
					now={0}
					onNavigate={stay}
					season={SEASON}
					snapshot={withBoards({})}
					stats={{
						achievements: null,
						classes: null,
						leaderboards: null,
						mvm: null,
					}}
				/>
			);
		answer(store.gateRead, only("runs"));
		answer(entities.mapsRead, ONE_MAP);
		const one = hub();
		expect(one).toContain('href="/records/map/mvm_mannworks"');
		expect(one).not.toContain('aria-label="Records"');
		answer(store.gateRead, only("runs", "gauntlet"));
		timer.set("", TIMED);
		const two = hub();
		expect(two).toContain('aria-label="Records"');
		expect(two).toContain(">Maps<");
		expect(two).toContain(">Gauntlet<");
		expect(two).not.toContain(">Ranking<");
	});
});
