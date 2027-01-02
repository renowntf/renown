// MvM stats: every per-merc number Renown keeps from Mann vs. Machine, with
// its label, group and unit. The plugin counts them (renown/mvm_stats.inc for
// the keys in MVM_STAT_KEYS, the older 28 in renown/common.inc), the API keeps
// a career and a season total per merc and one community total
// (apps/server/src/stat-totals-store.ts), and the site shows them by group.
// Where each one comes from, and what TF2 has that is not tracked, is in the
// docs page "MvM stats". Keep this file the same in both worktrees.
//
// Every total is a plain JavaScript number: exact up to 2^53 - 1, far past
// what 32-bit counters wrap at, and never negative.

import { type CanteenUse, parseCanteenUse } from "./canteens";
import { CLASS_STAT_KEYS, CLASS_STAT_ROWS } from "./class-stat-keys";
import type { StatKey } from "./player-stats";

export const STAT_GROUPS = [
	{ id: "combat", label: "Combat" },
	{ id: "support", label: "Support" },
	{ id: "medic", label: "Medic" },
	{ id: "engineer", label: "Engineer" },
	{ id: "economy", label: "Economy" },
	{ id: "objective", label: "Objective" },
	{ id: "survival", label: "Survival" },
] as const;
export type StatGroupId = (typeof STAT_GROUPS)[number]["id"];

/** The stats this file adds to the 28 the plugin kept before. */
export const MVM_STAT_KEYS = [
	"tankDamage",
	"medicRobotsKilled",
	"bombCarriersKilled",
	"critKills",
	"sentryKills",
	"ammoFired",
	"markedForDeath",
	"damageAssist",
	"healingAssist",
	"damageBlocked",
	"bonusPoints",
	"supportPoints",
	"points",
	"uberchargesDeployed",
	"shieldDamageBlocked",
	"canteensShared",
	"teleportsProvided",
	"upgradesBought",
	"upgradeCredits",
	"buybacks",
	"buybackCredits",
	"canteensUsed",
	"wavesLost",
	"topWaves",
	"flawlessVictories",
	"healingReceived",
	"healthOnHit",
	...CLASS_STAT_KEYS,
] as const;
export type MvmStatKey = (typeof MVM_STAT_KEYS)[number];
export type CatalogStatKey = StatKey | MvmStatKey;

/** A total that adds up, or a best that only ever rises. */
export type StatKind = "counter" | "best";

export interface StatDefinition {
	id: CatalogStatKey;
	label: string;
	group: StatGroupId;
	/** The word after the number: "damage", "robots", "HP restored". */
	unit: string;
	kind: StatKind;
	/** Shown value = stored value / scale (seconds shown as hours). */
	scale?: number;
	/** What counts it, for the docs and the site's tooltip. */
	source: string;
}

function stat(
	id: CatalogStatKey,
	label: string,
	group: StatGroupId,
	unit: string,
	source: string,
	extra: Partial<StatDefinition> = {}
): StatDefinition {
	return { group, id, kind: "counter", label, source, unit, ...extra };
}

// biome-ignore format: a table, one stat per row
export const STAT_CATALOG: readonly StatDefinition[] = [
	stat("damage", "Damage dealt to robots", "combat", "damage", "player_hurt on a robot"),
	stat("tankDamage", "Damage dealt to tanks", "combat", "damage", "Scoreboard Damage to tanks (m_iDamageBoss)"),
	stat("bossDamage", "Damage to charged robots", "combat", "damage", "Damage to high-tier charged robots"),
	stat("kills", "Kills", "combat", "kills", "player_death"),
	stat("assists", "Assists", "combat", "assists", "player_death assister"),
	stat("robotsKilled", "Robots destroyed", "combat", "robots", "player_death on a robot"),
	stat("giantsKilled", "Giants destroyed", "combat", "robots", "player_death on a giant robot"),
	stat("medicRobotsKilled", "Medic robots destroyed", "combat", "robots", "player_death on a Medic robot"),
	stat("bombCarriersKilled", "Bomb carriers destroyed", "combat", "robots", "player_death on a robot that held the bomb"),
	stat("tanksDestroyed", "Tanks destroyed", "combat", "tanks", "Robot log, who hit the tank"),
	stat("sentryBustersDestroyed", "Sentry Busters destroyed", "combat", "robots", "Robot log, who hit the buster"),
	stat("critKills", "Critical kills", "combat", "kills", "player_death crit_type 2 on a robot"),
	stat("headshots", "Headshots", "combat", "kills", "mvm_sniper_headshot_currency"),
	stat("backstabs", "Backstabs", "combat", "kills", "Backstab kills"),
	stat("ammoFired", "Ammo rounds fired", "combat", "rounds", "Every primary and secondary attack (TF2_CalcIsAttackCritical)"),
	stat("markedForDeath", "Robots marked for death", "combat", "robots", "mvm_scout_marked_for_death"),
	stat("halloweenBosses", "Halloween bosses", "combat", "bosses", "Halloween boss side objectives"),
	stat("supportPoints", "Support points scored", "support", "points", "Scoreboard Support: damage assist + healing assist + damage blocked + 25 per bonus point"),
	stat("points", "Points", "support", "points", "Scoreboard Score (m_iTotalScore)"),
	stat("damageAssist", "Damage assist", "support", "damage", "Scoreboard m_iDamageAssist"),
	stat("healingAssist", "Healing assist", "support", "HP", "Scoreboard m_iHealingAssist"),
	stat("damageBlocked", "Damage blocked", "support", "damage", "Scoreboard m_iDamageBlocked"),
	stat("bonusPoints", "Bonus points", "support", "points", "Scoreboard m_iBonusPoints"),
	stat("healing", "Healing given", "medic", "HP restored", "player_healed, healer side"),
	stat("uberchargesDeployed", "ÜberCharges deployed", "medic", "charges", "player_chargedeployed"),
	stat("revives", "Revives", "medic", "revives", "revive_player_complete"),
	stat("shieldDamageBlocked", "Shield damage blocked", "medic", "damage", "medigun_shield_blocked_damage"),
	stat("canteensShared", "Canteens shared", "medic", "canteens", "mvm_medic_powerup_shared"),
	stat("buildingsBuilt", "Buildings built", "engineer", "buildings", "player_builtobject"),
	stat("buildingsDestroyed", "Buildings destroyed", "engineer", "buildings", "object_destroyed"),
	stat("sentryKills", "Sentry kills", "engineer", "kills", "player_death with a sentry gun as the inflictor"),
	stat("teleportsProvided", "Teleports provided", "engineer", "teleports", "player_teleported, another merc on your teleporter"),
	stat("creditsCollected", "Credits collected", "economy", "credits", "mvm_pickup_currency"),
	stat("upgradesBought", "Upgrades bought", "economy", "upgrades", "MVM_Upgrade at an upgrade station"),
	stat("upgradeCredits", "Credits spent on upgrades", "economy", "credits", "Cash before and after each MVM_Upgrade"),
	stat("canteensUsed", "Canteens used", "economy", "canteens", "player_used_powerup_bottle"),
	stat("buybacks", "Buybacks", "economy", "buybacks", "player_buyback"),
	stat("buybackCredits", "Credits spent on buybacks", "economy", "credits", "player_buyback cost"),
	stat("ducksEarned", "Stars earned", "economy", "stars", "Run stars"),
	stat("extractions", "Extractions", "economy", "extractions", "Expedition extractions"),
	stat("haulBanked", "Haul banked", "economy", "XP", "Expedition hauls taken out"),
	stat("bestHaul", "Best haul", "economy", "XP", "Largest haul taken out at once", { kind: "best" }),
	stat("wavesCleared", "Waves completed", "objective", "waves", "Waves cleared on RED from start to clear"),
	stat("wavesLost", "Waves lost", "objective", "waves", "mvm_wave_failed while on RED"),
	stat("topWaves", "A+ wave scores", "objective", "waves", "Waves cleared with all 5 stars"),
	stat("missionsCompleted", "Missions completed", "objective", "wins", "Runs completed with every wave"),
	stat("flawlessVictories", "Flawless victories", "objective", "wins", "Completed runs with no lost wave and no merc death"),
	stat("bestWave", "Best wave", "objective", "wave", "Deepest wave reached", { kind: "best" }),
	stat("gauntletRuns", "Gauntlet runs", "objective", "runs", "Gauntlet runs ended: the squad leaving, or the map ending"),
	stat("gauntletBestDepth", "Deepest Gauntlet run", "objective", "waves", "Most waves cleared in one Gauntlet run", { kind: "best" }),
	stat("perksPicked", "Perks picked", "objective", "perks", "Gauntlet perks taken after a cleared wave"),
	stat("bombsDeployed", "Bombs deployed", "objective", "bombs", "Invasion: the bomb went off with the merc's robot carrying it"),
	stat("defendersDestroyed", "Defenders destroyed", "objective", "bots", "Invasion: RED defender bots destroyed"),
	stat("bombResets", "Bomb resets", "objective", "resets", "mvm_bomb_reset_by_player"),
	stat("captures", "Captures", "objective", "captures", "Flag and point captures"),
	stat("deaths", "Deaths", "survival", "deaths", "player_death"),
	stat("damageTaken", "Damage taken", "survival", "damage", "Damage to the merc"),
	stat("healingReceived", "Healing received", "survival", "HP", "player_healed, patient side"),
	stat("healthOnHit", "Health from hits", "survival", "HP", "player_healonhit"),
	stat("timePlayedSeconds", "Time played", "survival", "hours", "Seconds in a run", { scale: 3600 }),
	...CLASS_STAT_ROWS.map((row) => stat(...row)),
];

const BY_ID = new Map<string, StatDefinition>(
	STAT_CATALOG.map((entry) => [entry.id, entry])
);

export function statDefinition(id: string): StatDefinition | undefined {
	return BY_ID.get(id);
}

export function isCatalogStatKey(value: unknown): value is CatalogStatKey {
	return typeof value === "string" && BY_ID.has(value);
}

export function isMvmStatKey(value: unknown): value is MvmStatKey {
	return (
		typeof value === "string" &&
		(MVM_STAT_KEYS as readonly string[]).includes(value)
	);
}

/** The stats of one group, in catalog order. */
export function statsOfGroup(group: StatGroupId): StatDefinition[] {
	return STAT_CATALOG.filter((entry) => entry.group === group);
}

/** Stats that have a leaderboard: every one. */
export const STAT_BOARD_KEYS: readonly CatalogStatKey[] = STAT_CATALOG.map(
	(entry) => entry.id
);
/** Stats summed on the "All mercs" page: the counters (a best does not add up). */
export const COMMUNITY_STAT_KEYS: readonly CatalogStatKey[] =
	STAT_CATALOG.filter((entry) => entry.kind === "counter").map(
		(entry) => entry.id
	);

/** What one run reports for the merc: the in-game scoreboard set and more.
 *  TF2's MvM scoreboard columns (tf_hud_mann_vs_machine_scoreboard.cpp) are
 *  Score (points), Damage, Tank (tankDamage), Healing, Support
 *  (supportPoints) and Credits (creditsCollected). */
export const RUN_STAT_KEYS = [
	"kills",
	"deaths",
	"assists",
	"damage",
	"healing",
	"creditsCollected",
	"damageTaken",
	"giantsKilled",
	"tanksDestroyed",
	...MVM_STAT_KEYS.filter((key) => key !== "flawlessVictories"),
] as const;
export type RunStatKey = (typeof RUN_STAT_KEYS)[number];
export type RunScoreboard = Partial<Record<RunStatKey, number>>;

/** Most one stat can grow in one sync (one 32-bit counter's worth). */
export const STAT_DELTA_CAP = 2_147_483_647;

/** A count as stored: a whole number from 0 to 2^53 - 1, never negative. */
export function safeCount(value: unknown): number {
	let number = 0;
	if (typeof value === "number") {
		number = value;
	} else if (typeof value === "bigint") {
		number = Number(value);
	} else if (
		typeof value === "object" &&
		value !== null &&
		typeof (value as { toNumber?: unknown }).toNumber === "function"
	) {
		// A MongoDB Long or Double.
		number = Number((value as { toNumber: () => number }).toNumber());
	}
	if (!Number.isFinite(number) || number <= 0) {
		return 0;
	}
	return Math.min(Number.MAX_SAFE_INTEGER, Math.floor(number));
}

/**
 * What each stat grew by from one report of a game server to its next. A
 * stat that went down (the server's record was reset) grew by nothing, and
 * no stat grows by more than STAT_DELTA_CAP in one sync.
 */
export function statDeltas(
	previous: Readonly<Record<string, unknown>> | null | undefined,
	next: Readonly<Record<string, unknown>>,
	keys: readonly string[] = COMMUNITY_STAT_KEYS
): Record<string, number> {
	const deltas: Record<string, number> = {};
	for (const key of keys) {
		const grown = safeCount(next[key]) - safeCount(previous?.[key]);
		if (grown > 0) {
			deltas[key] = Math.min(STAT_DELTA_CAP, grown);
		}
	}
	return deltas;
}

/** Two sets of totals added up, key by key. */
export function addStatTotals(
	left: Readonly<Record<string, unknown>>,
	right: Readonly<Record<string, unknown>>
): Record<string, number> {
	const sum: Record<string, number> = {};
	for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
		sum[key] = Math.min(
			Number.MAX_SAFE_INTEGER,
			safeCount(left[key]) + safeCount(right[key])
		);
	}
	return sum;
}

/** The value as shown: hours for time, the count for the rest. */
export function statShownValue(id: string, stored: unknown): number {
	const scale = statDefinition(id)?.scale ?? 1;
	const value = safeCount(stored);
	return scale === 1 ? value : Math.floor((value * 10) / scale) / 10;
}

/** Every digit, with commas: 140,278,020,214. Hours keep one decimal. */
export function formatStatFull(value: number): string {
	const safe = Number.isFinite(value) && value > 0 ? value : 0;
	return safe.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

const SHORT_STEPS = [
	{ size: 1e12, suffix: "T" },
	{ size: 1e9, suffix: "B" },
	{ size: 1e6, suffix: "M" },
	{ size: 1e3, suffix: "K" },
] as const;

/** A short form: 140.3B, 2.5M, 12.4K; below 10,000 the full number. */
export function formatStatShort(value: number): string {
	const safe = Number.isFinite(value) && value > 0 ? value : 0;
	if (safe < 10_000) {
		return formatStatFull(safe);
	}
	// Rounded to one decimal; 999.96K reads 1M, not 1,000K.
	for (const [index, step] of SHORT_STEPS.entries()) {
		const shown = Math.round((safe / step.size) * 10) / 10;
		if (shown >= 1 || index === SHORT_STEPS.length - 1) {
			const larger = SHORT_STEPS[index - 1];
			if (shown >= 1000 && larger) {
				return `${Math.round((safe / larger.size) * 10) / 10}${larger.suffix}`;
			}
			return `${shown.toLocaleString("en-US", { maximumFractionDigits: 1 })}${step.suffix}`;
		}
	}
	return formatStatFull(safe);
}

// Answers of the API (apps/server/src/routes/mvm-stats.ts).

export const STAT_SCOPES = ["career", "season"] as const;
export type StatScope = (typeof STAT_SCOPES)[number];

/** Most mercs one stat board lists. */
export const STAT_BOARD_SIZE = 50;

export interface StatBoardRow {
	rank: number;
	steamId: string;
	displayName: string;
	/** Stored value (seconds for time); the site shows statShownValue. */
	value: number;
	/** The merc's country once the country boards know it; null otherwise. */
	country: string | null;
}

/** GET /api/renown/stats/board?stat=&scope=career|season&country= */
export interface StatBoardAnswer {
	stat: CatalogStatKey;
	scope: StatScope;
	seasonNumber: number;
	country: string | null;
	rows: StatBoardRow[];
	generatedAt: string;
}

/** GET /api/renown/stats/community: every merc's totals added up. */
export interface CommunityStatsAnswer {
	/** Mercs with at least one stat on record. */
	mercs: number;
	seasonNumber: number;
	career: Record<string, number>;
	season: Record<string, number>;
	generatedAt: string;
}

/** GET /api/renown/stats/player/:steamId: one merc's career and season. */
export interface PlayerStatSheet {
	/** Their canteens by kind over every run that counted kinds
	 * (canteens.ts); missing when there is none. */
	canteens?: CanteenUse;
	steamId: string;
	displayName: string;
	seasonNumber: number;
	career: Record<string, number>;
	season: Record<string, number>;
	updatedAt: string | null;
}

/** One merc's value on a board, before ranking. */
export interface StatBoardCandidate {
	steamId: string;
	displayName: string;
	value: number;
	country?: string | null;
}

/** Highest first, ties by Steam ID; only mercs with something to show. */
export function rankStatBoard(
	candidates: readonly StatBoardCandidate[],
	size = STAT_BOARD_SIZE
): StatBoardRow[] {
	return candidates
		.map((entry) => ({ ...entry, value: safeCount(entry.value) }))
		.filter((entry) => entry.value > 0)
		.sort(
			(left, right) =>
				right.value - left.value || left.steamId.localeCompare(right.steamId)
		)
		.slice(0, size)
		.map((entry, index) => ({
			country: entry.country ?? null,
			displayName: entry.displayName,
			rank: index + 1,
			steamId: entry.steamId,
			value: entry.value,
		}));
}

function countsOf(value: unknown): Record<string, number> {
	const counts: Record<string, number> = {};
	if (typeof value !== "object" || value === null) {
		return counts;
	}
	for (const [key, raw] of Object.entries(value)) {
		if (isCatalogStatKey(key)) {
			counts[key] = safeCount(raw);
		}
	}
	return counts;
}

function record(value: unknown): Record<string, unknown> | null {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

export function parseStatBoard(value: unknown): StatBoardAnswer | null {
	const row = record(value);
	if (!(row && isCatalogStatKey(row.stat) && Array.isArray(row.rows))) {
		return null;
	}
	return {
		country: typeof row.country === "string" ? row.country : null,
		generatedAt: typeof row.generatedAt === "string" ? row.generatedAt : "",
		rows: row.rows.flatMap((entry) => {
			const item = record(entry);
			if (
				!(
					item &&
					typeof item.steamId === "string" &&
					typeof item.displayName === "string"
				)
			) {
				return [];
			}
			return [
				{
					country: typeof item.country === "string" ? item.country : null,
					displayName: item.displayName,
					rank: safeCount(item.rank),
					steamId: item.steamId,
					value: safeCount(item.value),
				},
			];
		}),
		scope: row.scope === "season" ? "season" : "career",
		seasonNumber: safeCount(row.seasonNumber),
		stat: row.stat,
	};
}

export function parseCommunityStats(
	value: unknown
): CommunityStatsAnswer | null {
	const row = record(value);
	if (!row) {
		return null;
	}
	return {
		career: countsOf(row.career),
		generatedAt: typeof row.generatedAt === "string" ? row.generatedAt : "",
		mercs: safeCount(row.mercs),
		season: countsOf(row.season),
		seasonNumber: safeCount(row.seasonNumber),
	};
}

export function parsePlayerStatSheet(value: unknown): PlayerStatSheet | null {
	const row = record(value);
	if (!(row && typeof row.steamId === "string")) {
		return null;
	}
	const canteens = parseCanteenUse(row.canteens);
	return {
		...(canteens ? { canteens } : {}),
		career: countsOf(row.career),
		displayName:
			typeof row.displayName === "string"
				? row.displayName
				: `Steam ${row.steamId.slice(-6)}`,
		season: countsOf(row.season),
		seasonNumber: safeCount(row.seasonNumber),
		steamId: row.steamId,
		updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : null,
	};
}

/** A run's scoreboard as the API keeps it, from the plugin's run report. */
export function parseRunScoreboard(value: unknown): RunScoreboard | undefined {
	const row = record(value);
	if (!row) {
		return undefined;
	}
	const board: RunScoreboard = {};
	for (const key of RUN_STAT_KEYS) {
		if (key in row) {
			board[key] = safeCount(row[key]);
		}
	}
	return Object.keys(board).length > 0 ? board : undefined;
}
