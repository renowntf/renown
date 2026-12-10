import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import type {
	CommunityStatsAnswer,
	PlayerStatSheet,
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

const loads: {
	board: StatLoad<StatBoardAnswer>;
	community: StatLoad<CommunityStatsAnswer>;
	player: StatLoad<PlayerStatSheet>;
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

const SHEET: PlayerStatSheet = {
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
