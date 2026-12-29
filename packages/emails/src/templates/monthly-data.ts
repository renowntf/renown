// The data a monthly report is built from.

import type { RecordsPageData } from "../records-page";
import type { TfClass } from "../types";
import type { EarnedAward } from "./achievement";

export interface MonthlyActivity {
	/** Left out when the runs did not count them. */
	giantsDestroyed?: number | null;
	hoursPlayed?: number | null;
	missionsCleared: number;
	missionsPlayed: number;
	robotsDestroyed: number;
	/** Left out when the runs did not count them. */
	tanksDestroyed?: number | null;
	wavesCleared: number;
}

export interface MonthlyXp {
	/** XP earned this month. */
	earned: number;
	levelEnd: number;
	/** Season level at the start and end of the month. */
	levelStart: number;
	/** Progress from levelEnd to the next level, 0 to 1. */
	progress?: number | null;
	/** "Season 11". */
	seasonName: string;
}

export interface MonthlyBestRun {
	/** "Mannworks, Advanced". */
	boardName?: string | null;
	/** "Advanced". */
	difficulty?: string | null;
	/** "mvm_mannworks": picks /assets/maps/<mapId>.png. */
	mapId?: string | null;
	/** Override the map picture, a site path. */
	mapImagePath?: string | null;
	mapName: string;
	missionName: string;
	/** Place on that mission's board, if ranked. */
	place?: number | null;
	/** Run time in seconds. */
	seconds: number;
}

export interface MonthlyMasteryGain {
	classId: TfClass;
	/** I to V. */
	numeral: string;
	/** Rank title: "Veteran". */
	rank: string;
}

export interface MonthlyPlacement {
	/** "Rottenburg speed run". */
	boardName: string;
	place: number;
	/** What put them there: "14:02" or "8,410 robots". */
	value: string;
}

export interface MonthlyGoal {
	current: number;
	/** "Giant Slayer, Silver". */
	label: string;
	/** "+500 XP and a Silver coin". */
	reward?: string | null;
	target: number;
	/** "giants", "contracts": the unit for current and target. */
	unit?: string | null;
}

export interface MonthlyNewSeason {
	/** "31 December". */
	endsOn?: string | null;
	/** One or two sentences on what is new. */
	headline?: string | null;
	/** "Season 12". */
	name: string;
	/** Site path for the season page. */
	path?: string | null;
	/** "1 December". */
	startsOn: string;
}

export interface MonthlyReportData extends RecordsPageData {
	activity: MonthlyActivity;
	/** Coins, medals and titles earned this month. */
	awards?: readonly EarnedAward[];
	bestRun?: MonthlyBestRun | null;
	/** Top 3 finishes on any board, if any. */
	leaderboards?: readonly MonthlyPlacement[];
	masteryGains?: readonly MonthlyMasteryGain[];
	/** "November 2026". */
	monthLabel: string;
	mostPlayedClass?: {
		classId: TfClass;
		share: number;
		hours?: number | null;
	} | null;
	newSeason?: MonthlyNewSeason | null;
	/** The closest achievement tiers and contracts. */
	nextGoals?: readonly MonthlyGoal[];
	/** For a quiet month: what changed while they were away. */
	whatsNew?: readonly string[];
	/** Left out when the month's XP is not known: the mail then says nothing of it. */
	xp?: MonthlyXp | null;
}
