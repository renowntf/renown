// Metal, the only currency of the Mann Co. Catalog, counted in Scrap
// (3 Scrap = 1 Reclaimed, 9 Scrap = 1 Refined) and earned in play.

/** Scrap in one Reclaimed and in one Refined. */
export const METAL_RECLAIMED = 3;
export const METAL_REFINED = 9;

/**
 * Metal a merc earns in play, in Scrap. The API credits each once per source
 * event (see cosmetics-api.mdx), so a replayed sync never pays twice.
 */
export const METAL_EARNINGS = {
	/** Each cleared wave (at most METAL_WAVES_PER_RUN per run). */
	wave: 1,
	/** Each daily contract. */
	dailyContract: 1,
	/** Each weekly contract, and each contract tied to a mission. */
	weeklyContract: METAL_RECLAIMED,
	missionContract: METAL_RECLAIMED,
	/** Each banked extraction haul (Expeditions). */
	extraction: METAL_RECLAIMED,
	/** Each season contract. */
	seasonContract: METAL_REFINED,
	/** Each mission cleared at 5 stars. */
	fiveStarClear: METAL_REFINED,
	/** Every 10 season levels. */
	tenSeasonLevels: METAL_REFINED,
	/** The daily duty punch (DUTY_PUNCH_SCRAP); its star days pay more. */
	dailyDuty: 1,
} as const;

/** Waves one run pays metal for, so an endless run cannot farm it. */
export const METAL_WAVES_PER_RUN = 10;

/** Metal for people: "2 Refined", "1 Refined 1 Reclaimed 2 Scrap". */
export function formatMetalScrap(scrap: number): string {
	const whole = Math.max(0, Math.floor(scrap));
	const refined = Math.floor(whole / METAL_REFINED);
	const reclaimed = Math.floor((whole % METAL_REFINED) / METAL_RECLAIMED);
	const rest = whole % METAL_RECLAIMED;
	const parts = [
		refined ? `${refined} Refined` : "",
		reclaimed ? `${reclaimed} Reclaimed` : "",
		rest ? `${rest} Scrap` : "",
	].filter(Boolean);
	return parts.length > 0 ? parts.join(" ") : "0 Scrap";
}
