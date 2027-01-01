import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import type { TimerBoardRow } from "@renown/game-data";

import { answer, only } from "./board-answers-fake";
import {
	BOARD_ROW,
	DEEP,
	EMPTY_WORDS,
	FEED,
	fakeBoardScreens,
	forgetScreens,
	gauntletRuns,
	HUB,
	RANK_ROW,
	render,
	SEASON,
	SHARED,
	TIMED,
	timer,
	withBoards,
} from "./board-screens-fakes";
import type * as EntitiesModule from "./board-entities-store";
import type * as BoardModule from "./portal/records-board";
import type * as BoardRunsModule from "./portal/records-board-runs";
import type * as GauntletModule from "./portal/records-gauntlet";
import type * as HeldModule from "./portal/records-held";
import type * as MapsModule from "./portal/records-maps";
import type * as HubModule from "./portal/records-view";
import type * as MissionsModule from "./portal/records-view-missions";
import type * as RankingModule from "./portal/records-view-ranking";
import type * as RecentModule from "./portal/records-view-recent";
import type * as StoreModule from "./records-gate-store";

// Every kind of board on the Records screens, zero rows and one row (owner,
// 8 Dec 2026): with none, no heading, no card and no empty text; with one,
// the board as it is, and a picker with one option gives way. An answer that
// is on its way says so. Example data
// only. The boards that were on Stats are in board-screens.test.tsx.

let store: typeof StoreModule;
let entities: typeof EntitiesModule;
let Wall: typeof MapsModule.MapsWall;
let Missions: typeof MissionsModule.MissionsIndex;
let Recent: typeof RecentModule.RecentView;
let Top: typeof BoardRunsModule.TopRun;
let Tops: typeof BoardModule.TopTimes;
let MissionBoard: typeof BoardModule.RecordsBoard;
let Held: typeof HeldModule.HeldBlocks;
let kept: typeof HeldModule.keptAnswer;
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
	({ RecordsBoard: MissionBoard, TopTimes: Tops } = await import(
		"./portal/records-board"
	));
	({ HeldBlocks: Held, keptAnswer: kept } = await import(
		"./portal/records-held"
	));
	({ RecordsView: Hub } = await import("./portal/records-view"));
	({ RankingView: Ranking } = await import("./portal/records-view-ranking"));
	({ RecordsGauntlet: Gauntlet } = await import("./portal/records-gauntlet"));
});

afterEach(forgetScreens);

/** The hub's navigation, which a static render never calls. */
const stay = () => undefined;

describe("Records boards", () => {
	test("the wall: every map with a mission, runs or none", () => {
		// Game data: the wall stands before the gate answers and with no run.
		const html = render(<Wall summaries={[]} />);
		expect(html).toContain('href="/records/map/mvm_mannworks"');
		expect(html).toContain('href="/records/map/mvm_decoy"');
		expect(html).toContain("Mann Co. maps");
		// A print counts records only on a map that has one.
		expect(html).not.toContain("mw-print__wr");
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

	test("recent records: on their way, nothing before the first, the feed", () => {
		answer(store.gateRead, only("timerFeed"));
		const recent = () => render(<Recent limit={30} mySteamId={null} now={0} />);
		expect(recent()).toContain("Fetching the recent records");
		timer.set("/recent", []);
		expect(recent()).toBe("");
		timer.set("/recent", [FEED]);
		expect(recent()).toContain("Recent records");
		expect(recent()).not.toContain("Fetching");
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
		expect(render(view)).toContain("Fetching the ranking");
		timer.set("/ranking", { ranked: 0, rows: [], you: null });
		expect(render(view)).toBe("");
		timer.set("/ranking", { ranked: 1, rows: [RANK_ROW], you: null });
		const html = render(view);
		expect(html).toContain("Merc One");
		expect(html).not.toContain('aria-label="Period"');
		expect(html).toContain("all time");
	});

	test("ranking: a link to a season that is over keeps it while it has a time", () => {
		answer(store.gateRead, only("timer"));
		const view = (
			<Ranking
				mySteamId={null}
				route={{ ...HUB, period: "s0", view: "ranking" }}
				shared={SHARED}
			/>
		);
		timer.set("/ranking?period=all", {
			ranked: 1,
			rows: [{ ...RANK_ROW, displayName: "Merc All" }],
			you: null,
		});
		timer.set("/ranking?period=s0", {
			ranked: 1,
			rows: [{ ...RANK_ROW, displayName: "Merc Past" }],
			you: null,
		});
		const html = render(view);
		expect(html).toContain("Merc Past");
		expect(html).toContain("Earlier season");
		timer.set("/ranking?period=s0", { ranked: 0, rows: [], you: null });
		const none = render(view);
		expect(none).toContain("Merc All");
		expect(none).not.toContain("Earlier season");
	});

	test("ranking: the podium shares the ranking on screen", () => {
		answer(store.gateRead, only("timer"));
		const rows = [1, 2, 3].map((place) => ({
			...RANK_ROW,
			place,
			steamId: `7656119800000000${place}`,
		}));
		timer.set("/ranking", { ranked: 3, rows, you: null });
		const html = render(
			<Ranking
				mySteamId={null}
				route={{ ...HUB, view: "ranking" }}
				shared={SHARED}
			/>
		);
		expect(decodeURIComponent(html)).toContain("/records?view=ranking");
	});

	test("ranking: the address's page, the last one past the end", () => {
		answer(store.gateRead, only("timer"));
		const answers = { ranked: 60, rows: [], you: null };
		timer.set("/ranking?period=all&offset=400&", answers);
		timer.set("/ranking?period=all&offset=50&", {
			...answers,
			rows: [{ ...RANK_ROW, displayName: "Merc 51", place: 51 }],
		});
		for (const page of [2, 9]) {
			const html = render(
				<Ranking
					mySteamId={null}
					route={{ ...HUB, page, view: "ranking" }}
					shared={SHARED}
				/>
			).replaceAll("<!-- -->", "");
			expect(html).toContain("Merc 51");
			expect(html).toContain("Page 2 of 2");
		}
	});

	test("ranking: a picked region with nobody keeps the picker and says so", () => {
		answer(store.gateRead, only("timer"));
		timer.set("/ranking", { ranked: 0, rows: [], you: null });
		const ranking = (region?: "sea") =>
			render(
				<Ranking
					mySteamId={null}
					route={{ ...HUB, region, view: "ranking" }}
					shared={SHARED}
				/>
			);
		expect(ranking()).toBe("");
		const html = ranking("sea");
		expect(html).toContain("No runs yet from Southeast Asia");
		expect(html).toContain("All regions");
	});

	test("Gauntlet: nothing with no run, the week left out when empty", () => {
		answer(store.gateRead, only("gauntlet"));
		expect(render(<Gauntlet mySteamId={null} now={0} />)).toContain(
			"Fetching the Gauntlet board"
		);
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

	test("a page past the end shows the last page", () => {
		const missionId = "mvm_mannworks_adv";
		answer(store.gateRead, only("timer"));
		answer(entities.boardPicksRead(missionId, "mission"), {
			boards: [{ category: "any", period: "all" }],
		});
		const board = { finishers: 26, rows: [], total: 26, you: null };
		const pageAt = (offset: number) =>
			`/board?category=any&limit=25&missionId=${missionId}&offset=${offset}&`;
		timer.set(pageAt(200), board);
		timer.set(pageAt(25), {
			...board,
			rows: [{ ...BOARD_ROW, place: 26, runId: "srv:r26" }],
		});
		const html = render(
			<MissionBoard
				route={{
					category: "any",
					kind: "board",
					missionId,
					page: 9,
					period: "all",
					track: "mission",
				}}
				shared={SHARED}
			/>
		).replaceAll("<!-- -->", "");
		expect(html).toContain("/records/run/srv%3Ar26");
		expect(html).toContain("Page 2 of 2");
	});

	test("a mission's board: on its way until its picks are in, then nothing for a mission with none", () => {
		const missionId = "mvm_mannworks_adv";
		answer(store.gateRead, only("timer"));
		const board = () =>
			render(
				<MissionBoard
					route={{
						category: "any",
						kind: "board",
						missionId,
						page: 1,
						period: "all",
						track: "mission",
					}}
					shared={SHARED}
				/>
			);
		expect(board()).toContain("Fetching this board");
		answer(entities.boardPicksRead(missionId, "mission"), { boards: [] });
		expect(board()).toBe("");
	});

	test("a page's blocks show together, once every answer is in", () => {
		const held = (ready: boolean) =>
			render(
				<Held ready={ready}>
					<p>Wave records</p>
				</Held>
			);
		// The page's answers are not enough: the gate opens the boards.
		expect(held(true)).toContain("data-waits");
		answer(store.gateRead, only("timer"));
		expect(held(false)).toContain("data-waits");
		expect(held(false)).toContain("rc-blocks__wait");
		const html = held(true);
		expect(html).toContain("Wave records");
		expect(html).not.toContain("data-waits");
		expect(html).not.toContain("rc-blocks__wait");
	});

	test("the last answer stays while the next one loads, and no longer", () => {
		expect(kept({ data: null, previous: 1, status: "loading" })).toBe(1);
		expect(kept({ data: 2, previous: 1, status: "ready" })).toBe(2);
		expect(kept({ data: null, previous: 1, status: "missing" })).toBeNull();
		expect(kept({ data: null, previous: 1, status: "error" })).toBeNull();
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
		// No row anywhere: the wall of maps alone, so no picker.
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
