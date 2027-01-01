// Tests only: the fakes and example data the board screen tests share
// (board-screens.test.tsx, board-records-screens.test.tsx). The timer and
// Gauntlet reads answer what a test puts in `timer` and `gauntletRuns`, and
// stay loading with nothing. Example data only.

import {
	emptyRunTotals,
	type GauntletBoardRun,
	getPortalSnapshot,
	type PortalSnapshot,
	type TimerBoardRow,
	type TimerFeedEntry,
	type TimerIndex,
	type TimerRankingRow,
} from "@renown/game-data";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { fakeSharedModule, forgetAnswers } from "./board-answers-fake";

/** The running season the record pages name periods by. */
export const SEASON = { id: "s1", label: "Season 1" } as const;

/** The timer answers a test gives, by the start of their path. */
export const timer = new Map<string, unknown>();

/** The Gauntlet board a test gives; null while loading. */
export const gauntletRuns: {
	value: { allTime: GauntletBoardRun[]; today: GauntletBoardRun[] } | null;
} = { value: null };

/** "Try again", which a static render never presses. */
const retry = () => undefined;

/** bun:test's mock, passed in so this file loads outside a test too. */
interface ModuleMocker {
	module: (path: string, factory: () => unknown) => void;
}

/** Swaps in the fakes; call before importing a screen. */
export async function fakeBoardScreens(mock: ModuleMocker): Promise<void> {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	// The map lettering loads Next's font loader, which only Next can run.
	mock.module("./map-fonts", () => ({
		mapFont: () => ({ family: "serif", scale: 1 }),
	}));
	const real = await import("./shared-answer");
	mock.module("./shared-answer", () => fakeSharedModule(real));
	const realTimer = await import("./use-timer");
	mock.module("./use-timer", () => ({
		...realTimer,
		useTimerAnswer: (path: string | null) => {
			const key = [...timer.keys()].find((start) => path?.startsWith(start));
			const data = key === undefined ? null : timer.get(key);
			return data === null || data === undefined
				? { data: null, previous: null, retry, status: "loading" }
				: { data, previous: data, retry, status: "ready" };
		},
	}));
	const realGauntlet = await import("./use-gauntlet-board");
	mock.module("./use-gauntlet-board", () => ({
		...realGauntlet,
		useGauntletBoard: () =>
			gauntletRuns.value
				? {
						data: { dayKey: "week-1", ...gauntletRuns.value },
						retry,
						status: "ready",
					}
				: { data: null, retry, status: "loading" },
	}));
}

/** Every fake back to unanswered. */
export function forgetScreens(): void {
	forgetAnswers();
	timer.clear();
	gauntletRuns.value = null;
}

export function render(node: ReactNode): string {
	return renderToStaticMarkup(node);
}

/** Words a board must never say with no rows (the owner's list). */
export const EMPTY_WORDS =
	/be the first|yet\b|board is empty|No runs|No names|Up for grabs|Nobody|Soon|record books|Records open with/i;

export const SNAPSHOT: PortalSnapshot = getPortalSnapshot(
	new Date("2026-12-08")
);

export const MERC_ROW = {
	displayName: "Merc One",
	rank: 1,
	unit: "XP",
	value: 1200,
};

export const RUN = {
	completed: true,
	displayName: "Merc One",
	ducksEarned: 0,
	durationSeconds: 900,
	id: "run-1",
	mapId: "mvm_mannworks",
	mission: "mvm_mannworks_advanced",
	mode: "rift",
	serverLabel: "SG 1",
	stars: 3,
	wave: 6,
	waveStars: [],
} as const;

export const TIMED: TimerIndex = {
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
		{
			finishers: 0,
			mapId: "mvm_decoy",
			missionId: "mvm_decoy_adv",
			record: null,
			seasonRecord: null,
			title: "Decoy",
			track: "mission",
			waves: 5,
			you: null,
		},
	],
	seasonId: "s1",
};

export const HUB = {
	kind: "hub",
	period: "all",
	track: null,
	view: "missions",
} as const;

export const SHARED = {
	authenticated: false,
	index: { data: TIMED, previous: TIMED, retry, status: "ready" },
	mySteamId: null,
	now: Date.parse("2026-12-08T01:00:00.000Z"),
	season: SEASON,
	seasonId: "s1",
} as const;

export const RANK_ROW: TimerRankingRow = {
	displayName: "Merc One",
	place: 1,
	points: 100,
	records: 1,
	runs: 1,
	steamId: "76561198000000001",
	tierId: "bronze",
};

export const FEED: TimerFeedEntry = {
	category: "any",
	finishedAt: "2026-12-08T00:00:00.000Z",
	gainMs: null,
	kind: "first-clear",
	missionId: "mvm_mannworks_adv",
	runId: "srv:r1",
	squad: [],
	timeMs: 1000,
	title: "Mannworks",
	track: "mission",
};

export const DEEP: GauntletBoardRun = {
	at: "2026-12-08T00:00:00.000Z",
	depth: 4,
	key: "srv:g1",
	map: "mvm_mannworks",
	seconds: 600,
	seed: null,
	squad: [
		{ classId: null, displayName: "Merc One", steamId: "76561198000000001" },
	],
	stars: 1,
};

export const BOARD_ROW: TimerBoardRow = {
	finishedAt: "2026-12-08T00:00:00.000Z",
	gapMs: 0,
	place: 1,
	points: 100,
	runId: "srv:r1",
	splitsMs: [1000],
	squad: [],
	timeMs: 1000,
};

export function withBoards(
	leaderboards: Partial<PortalSnapshot["leaderboards"]>,
	more: Partial<PortalSnapshot> = {}
): PortalSnapshot {
	return {
		...SNAPSHOT,
		activity: [],
		leaderboards: { ...SNAPSHOT.leaderboards, ...leaderboards },
		recentRuns: [],
		...more,
	};
}

/** The maps answer with one run on Mannworks. */
export const ONE_MAP = {
	generatedAt: "2026-12-08T00:00:00.000Z",
	maps: [{ ...emptyRunTotals(), map: "mvm_mannworks", runs: 1 }],
	total: { ...emptyRunTotals(), runs: 1 },
};
