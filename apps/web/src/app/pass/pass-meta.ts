// The /pass page's description and share card, from the season in force.
// The pass is as long as the live season config says (Admin sets it), so
// both are built per request from the API's season, never from a default.
// When the API cannot say, they say the length without a number.

import {
	BATTLE_PASS_MILESTONE_EVERY,
	BATTLE_PASS_THEME_IDS,
	passLevelsOf,
} from "@renown/game-data";

import { isRecord } from "@/lib/api-read";
import type { OgCardInput } from "@/lib/og";
import { readApi } from "@/lib/server-api";

/** What the page needs of the season in force. */
export interface PassSeason {
	passLevels: number;
}

/**
 * The season out of GET /api/renown/tunables (`{ season, ... }`, the season
 * in force), or null when the answer has no usable pass length.
 */
export function parsePassSeason(value: unknown): PassSeason | null {
	if (!(isRecord(value) && isRecord(value.season))) {
		return null;
	}
	const levels = value.season.passLevels;
	return typeof levels === "number" && Number.isInteger(levels) && levels > 0
		? { passLevels: passLevelsOf({ passLevels: levels }) }
		: null;
}

/** The season in force as the API serves it; null when it cannot say. */
export function loadPassSeason(): Promise<PassSeason | null> {
	return readApi("/api/renown/tunables", parsePassSeason);
}

/** The page's meta description. */
export function passDescription(season: PassSeason | null): string {
	if (!season) {
		return "The Renown season pass: Mann vs. Machine with a reward on every level and a headline reward on the last one. Free rewards are earned by playing.";
	}
	const levels = season.passLevels;
	return `The Renown season pass: ${levels} levels of Mann vs. Machine, a reward on every level and a headline reward at level ${levels}. Free rewards are earned by playing.`;
}

const THEMES_STAT = {
	label: "Themes",
	value: String(BATTLE_PASS_THEME_IDS.length),
};
const EARNED_LINE = "Every free reward is earned by playing.";

/** The share card's words and plates. */
export function passOgCard(season: PassSeason | null): OgCardInput {
	const card = {
		// The season's header art; cp_foundry.png is a tall overhead map.
		art: "/assets/og/season-0.jpg",
		kicker: "Season pass",
		title: "Climb the pass",
	};
	if (!season) {
		return {
			...card,
			lines: [
				"A reward on every level and a headline reward on the last one.",
				EARNED_LINE,
			],
			stats: [THEMES_STAT],
		};
	}
	const levels = season.passLevels;
	return {
		...card,
		lines: [
			`A reward on every level and a headline reward at level ${levels}.`,
			EARNED_LINE,
		],
		stats: [
			{ label: "Levels", value: String(levels) },
			{
				label: "Milestones",
				value: String(Math.floor(levels / BATTLE_PASS_MILESTONE_EVERY)),
			},
			THEMES_STAT,
		],
	};
}
