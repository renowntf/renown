import {
	type BossOverrides,
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_TUNABLES,
	effectiveTunables,
	type RenownAdminConfig,
	resolveSeason,
	type SeasonConfig,
	seasonScheduleWith,
	type TunableChange,
	type TunableOverrides,
	type TunableValues,
	tunableChanges,
	withoutRetiredTunables,
} from "@renown/game-data";
import { Effect } from "effect";

import type { StoredRenownConfig } from "./domain";
import { isRecord } from "./lib/stored-values";
import { Database } from "./services/database";
import { bossOverridesSchema } from "./tunables-schema";

// Admin tunables on the API side: the values in force for a config, the
// season in force by the schedule they set, and the change history kept in
// the config document (`renown_game_config/current`, `tunablesHistory`).

/** Changes kept in the history; older ones drop off. */
export const TUNABLES_HISTORY_MAX = 200;

const CONFIG = "renown_game_config";

/** One change: who, when, which key, the value before and after. */
export interface TunableHistoryEntry {
	at: string;
	by: { id: string; name: string };
	/** "dailyDuty.punchXp", or "bosses.captain-punch", "bosses.pins"... */
	key: string;
	new: unknown;
	old: unknown;
}

/**
 * The tunables and boss layer of a stored config. Tunables are kept as an
 * object without the keys a later build retired (effectiveTunables leaves any
 * bad value at its default), so Admin never gets a retired key back to save;
 * a boss layer whose shape no longer passes is left out.
 */
export function storedTunables(
	tunables: unknown,
	bossOverrides: unknown
): Pick<RenownAdminConfig, "bossOverrides" | "tunables"> {
	const out: { bossOverrides?: BossOverrides; tunables?: TunableOverrides } =
		{};
	if (isRecord(tunables)) {
		out.tunables = withoutRetiredTunables(tunables) as TunableOverrides;
	}
	if (bossOverrides !== undefined) {
		const parsed = bossOverridesSchema.safeParse(bossOverrides);
		if (parsed.success) {
			out.bossOverrides = parsed.data;
		}
	}
	return out;
}

/** The tunables in force for a config. */
export function tunablesOf(
	config: Pick<RenownAdminConfig, "tunables"> | null | undefined
): TunableValues {
	return effectiveTunables(config);
}

/** The season in force, by Admin's season schedule. */
export function seasonInForce(
	config: Pick<RenownAdminConfig, "season" | "tunables">,
	now: Date = new Date()
): SeasonConfig {
	return resolveSeason(
		config.season,
		now,
		seasonScheduleWith(effectiveTunables(config), config.tunables)
	);
}

/**
 * Whether progress tagged with a season counts in the season in force: it
 * does when it is that season's, and always when Admin turned off the reset
 * it stands for.
 */
export function countsThisSeason(
	values: TunableValues,
	reset: "resetLeaderboard" | "resetPassLevel" | "resetXp",
	same: boolean
): boolean {
	return same || !values.seasons[reset];
}

/** Service badges with the XP and the year cap in force. */
export function serviceStandingWith<
	Standing extends { badge: Badge | null; badges: Badge[] },
	Badge extends { xp: number; years: number },
>(standing: Standing, values: TunableValues): Standing {
	if (values === DEFAULT_TUNABLES) {
		return standing;
	}
	const tune = (badge: Badge): Badge => ({
		...badge,
		xp: values.serviceBadges.xp,
	});
	const badges = standing.badges
		.filter((badge) => badge.years <= values.serviceBadges.maxYears)
		.map(tune);
	return { ...standing, badge: badges.at(-1) ?? null, badges };
}

function sameValue(a: unknown, b: unknown): boolean {
	return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** What changed in the boss layer: per boss id, the custom bosses, the
 * orders and the pins. */
export function bossOverrideChanges(
	before: BossOverrides | null | undefined,
	after: BossOverrides | null | undefined
): TunableChange[] {
	const changes: TunableChange[] = [];
	const ids = new Set([
		...Object.keys(before?.bosses ?? {}),
		...Object.keys(after?.bosses ?? {}),
	]);
	for (const id of [...ids].sort()) {
		const a = before?.bosses?.[id];
		const b = after?.bosses?.[id];
		if (!sameValue(a, b)) {
			changes.push({ key: `bosses.${id}`, new: b ?? null, old: a ?? null });
		}
	}
	const customIds = new Set([
		...(before?.custom ?? []).map((entry) => entry.id),
		...(after?.custom ?? []).map((entry) => entry.id),
	]);
	for (const id of [...customIds].sort()) {
		const a = before?.custom?.find((entry) => entry.id === id);
		const b = after?.custom?.find((entry) => entry.id === id);
		if (!sameValue(a, b)) {
			changes.push({
				key: `bosses.custom.${id}`,
				new: b ?? null,
				old: a ?? null,
			});
		}
	}
	for (const cadence of ["weekly", "season"] as const) {
		const a = before?.order?.[cadence];
		const b = after?.order?.[cadence];
		if (!sameValue(a, b)) {
			changes.push({
				key: `bosses.order.${cadence}`,
				new: b ?? null,
				old: a ?? null,
			});
		}
	}
	if (!sameValue(before?.pins, after?.pins)) {
		changes.push({
			key: "bosses.pins",
			new: after?.pins ?? null,
			old: before?.pins ?? null,
		});
	}
	return changes;
}

/** History entries for a save, from what was stored before. */
export function historyEntries(
	before:
		| Pick<RenownAdminConfig, "bossOverrides" | "tunables">
		| null
		| undefined,
	after: Pick<RenownAdminConfig, "bossOverrides" | "tunables">,
	by: { id: string; name: string },
	at: Date
): TunableHistoryEntry[] {
	const changes = [
		...("tunables" in after && after.tunables !== undefined
			? tunableChanges(before?.tunables, after.tunables)
			: []),
		...("bossOverrides" in after && after.bossOverrides !== undefined
			? bossOverrideChanges(before?.bossOverrides, after.bossOverrides)
			: []),
	];
	return changes.map((change) => ({ at: at.toISOString(), by, ...change }));
}

/** The stored config document's tunables, boss layer and history. */
export const readStoredTunables = Effect.gen(function* () {
	const database = yield* Database;
	const stored = yield* database.run((db) =>
		db
			.collection<StoredRenownConfig>(CONFIG)
			.findOne(
				{ _id: "current" },
				{ projection: { bossOverrides: 1, tunables: 1, tunablesHistory: 1 } }
			)
	);
	const tuned = storedTunables(stored?.tunables, stored?.bossOverrides);
	const history = Array.isArray(stored?.tunablesHistory)
		? (stored.tunablesHistory as TunableHistoryEntry[])
		: [];
	return { ...tuned, history };
});

/**
 * Saves tunables and the boss layer (each only when given) and adds what
 * changed to the history, keeping the last TUNABLES_HISTORY_MAX entries.
 */
export const saveTunables = Effect.fn("saveTunables")(function* (
	next: Pick<RenownAdminConfig, "bossOverrides" | "tunables">,
	by: { id: string; name: string },
	at: Date
) {
	const database = yield* Database;
	const before = yield* readStoredTunables;
	const entries = historyEntries(before, next, by, at);
	const set: Record<string, unknown> = { updatedAt: at };
	if (next.tunables !== undefined) {
		set.tunables = next.tunables;
	}
	if (next.bossOverrides !== undefined) {
		set.bossOverrides = next.bossOverrides;
	}
	if (entries.length > 0) {
		set.tunablesHistory = [...before.history, ...entries].slice(
			-TUNABLES_HISTORY_MAX
		);
	}
	// With no config saved yet, the rest of it starts as the defaults, so
	// saving a tunable alone changes nothing else.
	const { tunables: _t, bossOverrides: _b, ...defaults } = DEFAULT_ADMIN_CONFIG;
	yield* database.run((db) =>
		db
			.collection<StoredRenownConfig>(CONFIG)
			.updateOne(
				{ _id: "current" },
				{ $set: set, $setOnInsert: defaults },
				{ upsert: true }
			)
	);
	return entries;
});
