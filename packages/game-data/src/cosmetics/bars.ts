// Australium bars, the only currency of the Mann Co. Catalog: one whole
// number, earned in play.

/**
 * Bars a merc earns in play. The API credits each once per source event
 * (see cosmetics-api.mdx), so a replayed sync never pays twice.
 */
export const BAR_EARNINGS = {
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

/** Bars for people: "1 Australium bar", "12 Australium bars". */
export function formatBars(n: number): string {
	const whole = Math.max(0, Math.floor(n));
	return `${whole} Australium ${whole === 1 ? "bar" : "bars"}`;
}
