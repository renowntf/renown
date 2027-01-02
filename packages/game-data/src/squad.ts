// The squad of a finished run, for the end screen's lineup: who played, as
// which class, and what each merc did. The game server reports each merc's
// part with their run; the API puts them together and sends them as `squad`
// next to `run` and `stats` on GET /api/renown/match.
//
// This file stands on its own, so the portal and the API can each use it
// without the rest of the game data.

import { type CanteenTally, parseCanteenTally } from "./canteens";
import { type RunAfk, runAfkOf } from "./run-afk";

/** The classes a merc can show as. The same list as `TF_CLASS_IDS`. */
const SQUAD_CLASS_IDS = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
] as const;

export type SquadClassId = (typeof SQUAD_CLASS_IDS)[number];

/** A full MvM team is six; this leaves room for the larger modes. */
export const MATCH_SQUAD_MAX = 10;

export interface MatchSquadMerc {
	/** Their AFK time in the run (run-afk.ts); missing when there was none. */
	afk?: RunAfk;
	/** A Steam avatar, when the API knows it. */
	avatarUrl: string | null;
	/** Their canteens in the run (canteens.ts); missing when they used none. */
	canteens?: CanteenTally;
	/** The class played when the run was last reported. Null when unknown. */
	classId: SquadClassId | null;
	/** Damage dealt in the run. Null from a game server older than the field. */
	damage: number | null;
	displayName: string;
	/** Healing done in the run. Null from an older game server. */
	healing: number | null;
	/** The merc's Steam ID, which also finds their equipped look. */
	playerId: string;
	/** Robots destroyed in the run. Null from an older game server. */
	robots: number | null;
	/** The merc reading the report. */
	you: boolean;
}

type Loose = Record<string, unknown>;

function isRecord(value: unknown): value is Loose {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A TF2 class id, or null for anything else. */
export function squadClassId(value: unknown): SquadClassId | null {
	return typeof value === "string" &&
		(SQUAD_CLASS_IDS as readonly string[]).includes(value)
		? (value as SquadClassId)
		: null;
}

function tally(value: unknown, max: number): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.min(max, Math.max(0, Math.trunc(value)))
		: null;
}

function parseMerc(value: unknown): MatchSquadMerc | null {
	if (!isRecord(value)) {
		return null;
	}
	const playerId =
		typeof value.playerId === "string" ? value.playerId.trim() : "";
	if (!playerId || playerId.length > 64) {
		return null;
	}
	const name =
		typeof value.displayName === "string" ? value.displayName.trim() : "";
	const avatar = typeof value.avatarUrl === "string" ? value.avatarUrl : "";
	const afk = runAfkOf(value.afk);
	const canteens = parseCanteenTally(value.canteens);
	return {
		...(afk ? { afk } : {}),
		avatarUrl:
			avatar.length <= 512 && avatar.startsWith("https://") ? avatar : null,
		...(canteens ? { canteens } : {}),
		classId: squadClassId(value.classId),
		damage: tally(value.damage, 2_147_483_647),
		displayName: name.slice(0, 64) || "Merc",
		healing: tally(value.healing, 2_147_483_647),
		playerId,
		robots: tally(value.robots, 1_000_000),
		you: value.you === true,
	};
}

/**
 * Reads the `squad` of a match answer. Empty when there is none, as from an
 * API older than the field. Only the first merc marked `you` stays marked.
 */
export function parseMatchSquad(value: unknown): MatchSquadMerc[] {
	if (!Array.isArray(value)) {
		return [];
	}
	const seen = new Set<string>();
	const squad: MatchSquadMerc[] = [];
	for (const entry of value) {
		const merc = parseMerc(entry);
		if (!merc || seen.has(merc.playerId)) {
			continue;
		}
		seen.add(merc.playerId);
		squad.push(merc);
		if (squad.length === MATCH_SQUAD_MAX) {
			break;
		}
	}
	const reader = squad.findIndex((merc) => merc.you);
	return squad.map((merc, index) => ({ ...merc, you: index === reader }));
}

/**
 * The squad in scoreboard order: most damage first, mercs without a number
 * last, ties by name. When the squad is larger than the screen shows, the
 * reader keeps a place.
 */
export function orderMatchSquad(
	squad: readonly MatchSquadMerc[]
): MatchSquadMerc[] {
	const ordered = [...squad].sort(
		(a, b) =>
			(b.damage ?? -1) - (a.damage ?? -1) ||
			a.displayName.localeCompare(b.displayName)
	);
	const shown = ordered.slice(0, MATCH_SQUAD_MAX);
	const reader = ordered.find((merc) => merc.you);
	if (reader && !shown.includes(reader)) {
		shown[shown.length - 1] = reader;
	}
	return shown;
}
