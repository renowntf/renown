// Run history readers: turn stored documents (API) and answers (site) into
// the shapes of run-history.ts. Anything malformed falls back to a default
// or is left out, so a bad row never breaks a page. Keep this file the same
// in both worktrees.

import type { TokenTier } from "./tokens";
import { TF_CLASS_IDS, type TfClassId } from "./live-match";
import {
	type ClearMerc,
	type MissionClear,
	RUN_HISTORY_MERC_KINDS,
	RUN_TOKEN_TIERS,
	RUN_UPGRADE_SLOTS,
	type RunHistoryMercKind,
	type TokenHold,
	TOKEN_SCOPE_COVERS,
	TOKEN_SCOPES,
	type TokenState,
	type UpgradeLevel,
	type UpgradeSnapshot,
	WAVE_CHARGED_KILL_KEYS,
	WAVE_RESULTS,
	WAVE_STAT_KEYS,
	type WaveMerc,
	type WaveMercStats,
	type WaveRecord,
} from "./run-history";

type Bag = Record<string, unknown>;

export function isBag(value: unknown): value is Bag {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function textOf(value: unknown, fallback = ""): string {
	return typeof value === "string" ? value : fallback;
}

/** A whole number from 0 up; anything else is 0. */
export function countOf(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;
}

/** An ISO time from a string or a Date; "" when neither. */
export function isoOf(value: unknown): string {
	const date =
		value instanceof Date
			? value
			: typeof value === "string"
				? new Date(value)
				: null;
	return date && Number.isFinite(date.getTime()) ? date.toISOString() : "";
}

export function oneOf<T extends string>(
	list: readonly T[],
	value: unknown
): T | null {
	return typeof value === "string" &&
		(list as readonly string[]).includes(value)
		? (value as T)
		: null;
}

export function listOf<T>(
	value: unknown,
	read: (entry: unknown) => T | null
): T[] {
	return Array.isArray(value)
		? value.map(read).filter((entry): entry is T => entry !== null)
		: [];
}

export function classOf(value: unknown): TfClassId | null {
	return oneOf(TF_CLASS_IDS, value);
}

function modeOf(value: unknown): "rift" | "expedition" | "aot" {
	return oneOf(["rift", "expedition", "aot"] as const, value) ?? "rift";
}

function upgradeOf(value: unknown): UpgradeLevel | null {
	if (!isBag(value) || typeof value.id !== "string" || !value.id) {
		return null;
	}
	const level = countOf(value.level);
	return level > 0
		? { credits: countOf(value.credits), id: value.id.slice(0, 64), level }
		: null;
}

export function upgradesOf(value: unknown): UpgradeSnapshot {
	const bag = isBag(value) ? value : {};
	const weapons: UpgradeSnapshot["weapons"] = {};
	const raw = isBag(bag.weapons) ? bag.weapons : {};
	for (const slot of RUN_UPGRADE_SLOTS) {
		const list = listOf(raw[slot], upgradeOf);
		if (list.length > 0) {
			weapons[slot] = list;
		}
	}
	return {
		credits: countOf(bag.credits),
		player: listOf(bag.player, upgradeOf),
		weapons,
	};
}

function holdOf(
	value: unknown,
	scope: (typeof TOKEN_SCOPES)[number]
): TokenHold {
	const bag = isBag(value) ? value : {};
	const raw = isBag(bag.counts) ? bag.counts : {};
	const counts = Object.fromEntries(
		RUN_TOKEN_TIERS.map((tier) => [tier, countOf(raw[tier])])
	) as Record<TokenTier, number>;
	const held = RUN_TOKEN_TIERS.filter((tier) => counts[tier] > 0);
	return {
		best: held.at(-1) ?? null,
		counts,
		covers: TOKEN_SCOPE_COVERS[scope],
	};
}

export function tokensOf(value: unknown): TokenState | null {
	if (!isBag(value)) {
		return null;
	}
	const classId = classOf(value.classId);
	if (!classId) {
		return null;
	}
	const raw = isBag(value.scopes) ? value.scopes : {};
	const scopes = Object.fromEntries(
		TOKEN_SCOPES.map((scope) => [scope, holdOf(raw[scope], scope)])
	) as TokenState["scopes"];
	return { classId, scopes };
}

function statsOf(value: unknown): WaveMercStats {
	const bag = isBag(value) ? value : {};
	const stats = Object.fromEntries(
		WAVE_STAT_KEYS.map((key) => [key, countOf(bag[key])])
	) as unknown as WaveMercStats;
	for (const key of WAVE_CHARGED_KILL_KEYS) {
		if (typeof bag[key] === "number") {
			stats[key] = countOf(bag[key]);
		}
	}
	return stats;
}

function kindOf(value: unknown): RunHistoryMercKind {
	return oneOf(RUN_HISTORY_MERC_KINDS, value) ?? "bot";
}

export function waveMercOf(value: unknown): WaveMerc | null {
	if (!isBag(value) || typeof value.id !== "string" || !value.id) {
		return null;
	}
	const kind = kindOf(value.kind);
	const steamId = kind === "player" ? textOf(value.steamId) || null : null;
	return {
		classes: listOf(value.classes, (entry) => {
			const classId = isBag(entry) ? classOf(entry.classId) : null;
			return classId && isBag(entry)
				? { classId, seconds: countOf(entry.seconds) }
				: null;
		}),
		endClass: classOf(value.endClass),
		id: value.id,
		joinedLate: value.joinedLate === true,
		kind,
		left: value.left === true,
		name: textOf(value.name, "Unknown merc").slice(0, 64),
		secondsOnTeam: countOf(value.secondsOnTeam),
		stats: statsOf(value.stats),
		steamId,
		tokens: kind === "player" ? tokensOf(value.tokens) : null,
		upgrades: upgradesOf(value.upgrades),
	};
}

export function waveRecordOf(value: unknown): WaveRecord | null {
	if (!isBag(value)) {
		return null;
	}
	const id = textOf(value.id) || textOf(value._id);
	const result = oneOf(WAVE_RESULTS, value.result);
	const startedAt = isoOf(value.startedAt);
	const endedAt = isoOf(value.endedAt);
	if (!(id && result && startedAt && endedAt)) {
		return null;
	}
	return {
		attempt: countOf(value.attempt) || 1,
		durationSeconds: countOf(value.durationSeconds),
		endedAt,
		finalWave: value.finalWave === true,
		id,
		lowestTeamSize: countOf(value.lowestTeamSize),
		map: textOf(value.map),
		missionId: textOf(value.missionId),
		mode: modeOf(value.mode),
		popfile: textOf(value.popfile),
		result,
		runId: textOf(value.runId),
		seasonNumber: countOf(value.seasonNumber),
		serverId: textOf(value.serverId),
		shortHanded: value.shortHanded === true,
		squad: listOf(value.squad, waveMercOf),
		startedAt,
		teamSize: countOf(value.teamSize),
		totalWaves: countOf(value.totalWaves),
		wave: countOf(value.wave),
	};
}

function clearMercOf(value: unknown): ClearMerc | null {
	const merc = waveMercOf(value);
	if (!(merc && isBag(value))) {
		return null;
	}
	return {
		classes: listOf(value.classes, classOf),
		endClass: merc.endClass,
		firstClear: merc.kind === "player" && value.firstClear === true,
		id: merc.id,
		kind: merc.kind,
		name: merc.name,
		steamId: merc.steamId,
		tokens: merc.tokens,
		upgrades: merc.upgrades,
		waves: listOf(value.waves, (wave) => countOf(wave) || null),
	};
}

export function missionClearOf(value: unknown): MissionClear | null {
	if (!isBag(value)) {
		return null;
	}
	const id = textOf(value.id) || textOf(value._id);
	const clearedAt = isoOf(value.clearedAt);
	if (!(id && clearedAt)) {
		return null;
	}
	return {
		alsoPlayed: listOf(value.alsoPlayed, clearMercOf),
		attemptsLost: countOf(value.attemptsLost),
		clearedAt,
		durationSeconds: countOf(value.durationSeconds),
		id,
		map: textOf(value.map),
		missionId: textOf(value.missionId),
		mode: modeOf(value.mode),
		runId: textOf(value.runId),
		seasonNumber: countOf(value.seasonNumber),
		serverFirst: value.serverFirst === true,
		serverId: textOf(value.serverId),
		squad: listOf(value.squad, clearMercOf),
		waveIds: listOf(value.waveIds, (entry) => textOf(entry) || null),
	};
}
