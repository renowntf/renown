// The full scoreboard's pure rules (live-scoreboard.tsx): its columns, the
// ones a match's report fills, the order of the mercs and what each cell
// says. Every number is the game server's own (plugin live_sync.inc); a
// column an older server leaves out for everyone is left off the board.

import type { LiveMatch, LiveMatchPlayer } from "@renown/game-data";
import { ENDLESS_SURVIVAL_LABEL, isEndlessSurvival } from "@renown/game-data";

import { boardPlayers, shortNumber } from "./live-board-rules";
import { formatNumber } from "./shared";

export type ScoreKey =
	| "score"
	| "kills"
	| "assists"
	| "deaths"
	| "damage"
	| "tankDamage"
	| "healing"
	| "support"
	| "credits"
	| "ping";

export interface ScoreColumn {
	key: ScoreKey;
	label: string;
	/** For a phone, where each cell carries its own label. */
	short: string;
}

/** The in-game scoreboard's columns with kills, assists and deaths after
 * the Score, in the order the board shows them. */
export const SCORE_COLUMNS: readonly ScoreColumn[] = [
	{ key: "score", label: "Score", short: "Score" },
	{ key: "kills", label: "Kills", short: "K" },
	{ key: "assists", label: "Assists", short: "A" },
	{ key: "deaths", label: "Deaths", short: "D" },
	{ key: "damage", label: "Damage", short: "Dmg" },
	{ key: "tankDamage", label: "Tank", short: "Tank" },
	{ key: "healing", label: "Healing", short: "Heal" },
	{ key: "support", label: "Support", short: "Supp" },
	{ key: "credits", label: "Money", short: "Cash" },
	{ key: "ping", label: "Ping", short: "Ping" },
];

/** Columns every report has, even from a plugin before the full board. */
const ALWAYS: ReadonlySet<ScoreKey> = new Set([
	"damage",
	"tankDamage",
	"healing",
	"support",
	"credits",
]);

function numberIn(player: LiveMatchPlayer, key: ScoreKey): number | null {
	const value = player[key];
	return typeof value === "number" ? value : null;
}

/** The columns this match fills: the five every report has, and each of
 * the others while at least one merc has a number in it. */
export function scoreColumns(
	players: readonly LiveMatchPlayer[]
): ScoreColumn[] {
	return SCORE_COLUMNS.filter(
		(column) =>
			ALWAYS.has(column.key) ||
			players.some((player) => numberIn(player, column.key) !== null)
	);
}

/** The mercs as the in-game board orders them: Score first while the
 * server reports it, then damage, then name. */
export function scorePlayers(match: LiveMatch): LiveMatchPlayer[] {
	return boardPlayers(match).toSorted(
		(a, b) =>
			(b.score ?? 0) - (a.score ?? 0) ||
			b.damage - a.damage ||
			a.displayName.localeCompare(b.displayName)
	);
}

/** What one cell says: the number (short on a phone), "Bot" in a bot's
 * ping like the game's board, and a dash where the server said nothing. */
export function scoreCell(
	player: LiveMatchPlayer,
	key: ScoreKey
): { full: string; short: string } {
	const value = numberIn(player, key);
	if (key === "ping") {
		if (player.bot) {
			return { full: "Bot", short: "Bot" };
		}
		return value === null
			? { full: "–", short: "–" }
			: { full: `${value} ms`, short: `${value}` };
	}
	if (value === null) {
		return { full: "–", short: "–" };
	}
	return { full: formatNumber(value), short: shortNumber(value) };
}

/** "Wave 4 of 7", an Expedition's threat, or "Endless survival". */
export function scoreStage(match: LiveMatch): string {
	if (isEndlessSurvival(match)) {
		return ENDLESS_SURVIVAL_LABEL;
	}
	if (typeof match.threat === "number") {
		return `Threat ${match.threat}`;
	}
	return match.waves
		? `Wave ${match.wave} of ${match.waves}`
		: `Wave ${match.wave}`;
}
