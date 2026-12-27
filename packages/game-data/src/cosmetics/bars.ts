// Australium bars, Renown's one currency: one whole number, earned in play
// and never sold. The Mann Co. Catalog, the spells and the weapon imprints
// all cost bars.

/**
 * Bars a merc earns in play. The API credits each once per source event
 * (see cosmetics-api.mdx), so a replayed sync never pays twice.
 */
export const BAR_EARNINGS = {
	/** Each career level, paid by the game server's grant (bar-grants.ts). */
	careerLevel: 1,
	/** The crystal a Cursed robot drops, for the merc who picks it up. */
	chaosCrystal: 2,
	/** Each daily contract. */
	dailyContract: 1,
	/** The daily duty punch (DUTY_PUNCH_BARS); its star days pay more. */
	dailyDuty: 1,
	/** Each banked extraction haul (Expeditions). */
	extraction: 3,
	/** Each mission cleared at 5 stars. */
	fiveStarClear: 9,
	missionContract: 3,
	/** Each season contract: the mission and map contracts, the season board
	 *  and weapon mastery. */
	seasonContract: 9,
	/** Each season level, paid like a career level. */
	seasonLevel: 2,
	/** Every 10 season levels. */
	tenSeasonLevels: 9,
	/** Each cleared wave (at most BAR_WAVES_PER_RUN per run). */
	wave: 1,
	/** Each weekly contract, and each daily contract tied to one mission or
	 *  AOT route (contract-bars.ts). */
	weeklyContract: 3,
} as const;

/** Waves one run pays bars for, so an endless run cannot farm it. */
export const BAR_WAVES_PER_RUN = 10;

/**
 * The most bars one merc gets from drops picked up in play (gold bars and
 * bundles): in one pickup, one match and one UTC day. The API holds every
 * pickup to them (bar-drops.ts); the plugin's cvars only set how often one
 * drops and what it holds.
 */
export const BAR_DROP_CAPS = { day: 10, match: 4, pickup: 3 } as const;

// The old second currency ------------------------------------------------------
//
// Until December 2026 spells and imprints cost a second currency that the
// game server kept. It paid 5 per career level and 10 per season level, 10
// per Cursed crystal, and 10 to 100 per level milestone; an imprint cost 40 to
// 120 of it. Per hour of play that is about five times what the bars pay
// that a merc would spend on spells (see docs/internal/cosmetics.md), so
// every old amount is divided by 5: the earnings above pay a fifth of the
// old amount in bars, the spells cost a fifth (spells.ts), and a spell takes
// the same play time as before. Each merc's old balance is converted once at
// the same rate, rounded up (shard-conversion.ts on the API).

/** Old units per Australium bar. */
export const SHARDS_PER_BAR = 5;

/** The bars an old balance converts to: a fifth, rounded up, never below 0. */
export function shardsToBars(shards: number): number {
	if (!Number.isFinite(shards) || shards <= 0) {
		return 0;
	}
	return Math.ceil(Math.floor(shards) / SHARDS_PER_BAR);
}

/** Bars for people: "1 Australium bar", "12 Australium bars". */
export function formatBars(n: number): string {
	const whole = Math.max(0, Math.floor(n));
	return `${whole} Australium ${whole === 1 ? "bar" : "bars"}`;
}
