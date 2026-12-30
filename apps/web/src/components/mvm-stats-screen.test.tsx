import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import type {
	ClassStatSheet,
	CommunityStatsAnswer,
	StatBoardAnswer,
} from "@renown/game-data";

import { answer, only } from "./board-answers-fake";
import { fakeBoardScreens, forgetScreens, render } from "./board-screens-fakes";
import type * as ScreenModule from "./portal/mvm-stats-screen";
import type * as StoreModule from "./records-gate-store";
import type { StatLoad } from "./use-mvm-stats";

// Stats > MvM stats: skeleton bars while the totals are on their way, then
// the merc's own sheet, every merc added up and the stat boards, each left
// out whole while the gate has no MvM stat rows. Example data only.

const MERC = "76561198000000001";
const SEASON = { id: "s1", label: "Season 1" } as const;

/** "3rd of 1,200". */
const PLACE = /\d(st|nd|rd|th) of /;

const loads: {
	board: StatLoad<StatBoardAnswer>;
	community: StatLoad<CommunityStatsAnswer>;
	player: StatLoad<ClassStatSheet>;
} = {
	board: { status: "loading" },
	community: { status: "loading" },
	player: { status: "loading" },
};

const COMMUNITY: CommunityStatsAnswer = {
	career: { damage: 5200 },
	generatedAt: "2026-12-08T00:00:00.000Z",
	mercs: 1,
	season: {},
	seasonNumber: 1,
};

const BOARD: StatBoardAnswer = {
	country: null,
	generatedAt: "2026-12-08T00:00:00.000Z",
	rows: [
		{
			country: null,
			displayName: "Merc One",
			rank: 1,
			steamId: MERC,
			value: 5200,
		},
	],
	scope: "career",
	seasonNumber: 1,
	stat: "damage",
};

const SHEET: ClassStatSheet = {
	career: { damage: 5200 },
	displayName: "Merc One",
	season: {},
	seasonNumber: 1,
	steamId: MERC,
	updatedAt: "2026-12-08T00:00:00.000Z",
};

let store: typeof StoreModule;
let Screen: typeof ScreenModule.MvmStatsScreen;

beforeAll(async () => {
	await fakeBoardScreens(mock);
	const real = await import("./use-mvm-stats");
	mock.module("./use-mvm-stats", () => ({
		...real,
		useCommunityStats: () => loads.community,
		usePlayerStatSheet: (steamId: string | null) =>
			steamId ? loads.player : { status: "missing" },
		useStatBoard: () => loads.board,
	}));
	store = await import("./records-gate-store");
	({ MvmStatsScreen: Screen } = await import("./portal/mvm-stats-screen"));
});

afterEach(() => {
	forgetScreens();
	loads.board = { status: "loading" };
	loads.community = { status: "loading" };
	loads.player = { status: "loading" };
});

function ready<T>(data: T): StatLoad<T> {
	return { data, status: "ready" };
}

describe("Stats > MvM stats", () => {
	test("on its way: skeleton bars, no sheet and no words on screen", () => {
		answer(store.gateRead, only("mvmStats"));
		const html = render(
			<Screen authenticated season={SEASON} steamId={MERC} />
		);
		expect(html).toContain('aria-busy="true"');
		expect(html).toContain("rn-skel");
		expect(html).not.toContain("All mercs");
		expect(html).not.toContain("Stat boards");
	});

	test("rows: my sheet, all mercs and the stat board, in that order", () => {
		answer(store.gateRead, only("mvmStats"));
		loads.community = ready(COMMUNITY);
		loads.board = ready(BOARD);
		loads.player = ready(SHEET);
		const html = render(
			<Screen authenticated season={SEASON} steamId={MERC} />
		);
		const mine = html.indexOf("My stats");
		const all = html.indexOf("All mercs");
		const boards = html.indexOf("Stat boards");
		expect(mine).toBeGreaterThan(-1);
		expect(all).toBeGreaterThan(mine);
		expect(boards).toBeGreaterThan(all);
		expect(html).toContain("Merc One");
		expect(html).toContain("Damage dealt to robots");
		expect(html).not.toContain('aria-busy="true"');
	});

	test("a picked board on its way, or not loaded: its pickers stay", () => {
		answer(store.gateRead, only("mvmStats"));
		loads.community = ready({
			...COMMUNITY,
			career: { damage: 5200, headshots: 7 },
		});
		const draw = () =>
			render(<Screen authenticated season={SEASON} steamId={MERC} />);
		const waiting = draw();
		expect(waiting).toContain("Stat boards");
		expect(waiting).toContain("Reading the board");
		loads.board = { retry: () => undefined, status: "failed" };
		const failed = draw();
		expect(failed).toContain("Stat boards");
		expect(failed).toContain("This board did not load.");
		expect(failed).toContain("Try again</button>");
		// An API without these boards: nothing, as before.
		loads.board = { status: "missing" };
		expect(draw()).not.toContain("Stat boards");
	});

	test("class stats: each class with a count, and the merc's place in it", () => {
		answer(store.gateRead, only("mvmStats"));
		loads.community = ready(COMMUNITY);
		loads.player = ready({
			...SHEET,
			career: { damage: 5200, headshots: 7, robotsMilked: 1430 },
			classRanks: {
				career: {
					headshots: { of: 4, rank: 2 },
					robotsMilked: { of: 1200, rank: 3 },
				},
				season: {},
			},
		});
		const html = render(
			<Screen authenticated season={SEASON} steamId={MERC} />
		);
		const mine = html.indexOf(">My stats<");
		const classes = html.indexOf(">Class stats<");
		expect(mine).toBeGreaterThan(-1);
		expect(classes).toBeGreaterThan(mine);
		expect(html.indexOf(">All mercs<")).toBeGreaterThan(classes);
		const section = html.slice(classes, html.indexOf(">All mercs<"));
		expect(section).toContain("Scout");
		expect(section).toContain("1,430");
		expect(section).toContain("3rd of 1,200");
		expect(section).toContain("Top 1%");
		// Four mercs are too few for a percentage.
		expect(section).toContain("2nd of 4");
		expect(section.match(/Top /g)?.length).toBe(1);
		// A stat and a class with nothing counted are not there.
		expect(section).not.toContain("Robots marked for death");
		expect(section).not.toContain("Pyro");
		expect(section).not.toContain("Season 1");
	});

	test("class stats from an API without places keep their unit", () => {
		answer(store.gateRead, only("mvmStats"));
		loads.community = ready(COMMUNITY);
		loads.player = ready({ ...SHEET, career: { headsCollected: 12 } });
		const html = render(
			<Screen authenticated season={SEASON} steamId={MERC} />
		);
		expect(html).toContain(">Class stats<");
		expect(html).toContain("Demoman");
		expect(html).not.toMatch(PLACE);
	});

	test("no class stat counted: no class stats, and no zero for them", () => {
		answer(store.gateRead, only("mvmStats"));
		loads.community = ready(COMMUNITY);
		loads.player = ready(SHEET);
		const html = render(
			<Screen authenticated season={SEASON} steamId={MERC} />
		);
		expect(html).not.toContain("Class stats");
		expect(html).not.toContain("Robots milked");
		expect(html).toContain("Robots marked for death");
	});

	test("signed out: the sign-in strip asks for your own sheet", () => {
		answer(store.gateRead, only("mvmStats"));
		loads.community = ready(COMMUNITY);
		loads.board = ready(BOARD);
		const html = render(
			<Screen authenticated={false} season={SEASON} steamId={null} />
		);
		expect(html).toContain("see your MvM stats");
		expect(html).not.toContain("My stats");
		expect(html).toContain("All mercs");
	});

	test("the gate closed: nothing at all, even with an answer", () => {
		expect(
			render(<Screen authenticated season={SEASON} steamId={MERC} />)
		).toBe("");
		loads.community = ready(COMMUNITY);
		loads.board = ready(BOARD);
		loads.player = ready(SHEET);
		expect(
			render(<Screen authenticated season={SEASON} steamId={MERC} />)
		).toBe("");
	});
});
