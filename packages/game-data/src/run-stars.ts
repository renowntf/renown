// Stars for a run by its clear time, the first star rules. Mission star
// times (par per wave from its popfile) are in wave-pars.ts; Expedition stars
// per ten waves of a session are the plugin's exp_rules.inc.

import type { GameModeId } from "./modes";

type StarThresholds = readonly [number, number, number, number, number];

/** Seconds per 8 waves for one to five stars, by map. */
const STAR_TIME_THRESHOLDS: Readonly<Record<string, StarThresholds>> = {
	cp_badlands: [1800, 1500, 1260, 1080, 900],
	koth_viaduct: [1500, 1260, 1080, 900, 780],
	mvm_goldshade: [2100, 1800, 1500, 1200, 1020],
	mvm_mannworks: [1800, 1500, 1260, 1080, 900],
	pl_upward: [1800, 1500, 1260, 1080, 900],
};

/** Every map without its own times. */
const DEFAULT_STAR_THRESHOLDS: StarThresholds = [2100, 1800, 1500, 1260, 1080];

function starThresholds(mapId: string): StarThresholds {
	return STAR_TIME_THRESHOLDS[mapId] ?? DEFAULT_STAR_THRESHOLDS;
}

/** An Expedition's stars: one per ten waves, rounded, 1 to 5. */
function expeditionStars(wave: number): number {
	return Math.min(
		5,
		Math.max(1, Math.floor(wave / 10) + (wave % 10 >= 5 ? 1 : 0))
	);
}

/**
 * The clear time each star needs on a mission, in seconds, from one star to
 * five: the same thresholds `calculateRunStars` uses, scaled to its waves.
 */
export function starParSeconds(
	mapId: string,
	waves: number
): readonly number[] {
	const scale = Math.max(1, waves) / 8;
	return starThresholds(mapId).map((seconds) => Math.round(seconds * scale));
}

export function calculateRunStars(
	mapId: string,
	mode: GameModeId,
	wave: number,
	durationSeconds: number,
	completed: boolean
): number {
	if (
		!completed ||
		wave <= 0 ||
		durationSeconds < 0 ||
		(mode === "rift" && wave < 8)
	) {
		return 0;
	}
	if (mode === "expedition") {
		return expeditionStars(wave);
	}
	const thresholds = starThresholds(mapId);
	const perWaveDuration = (durationSeconds * 8) / Math.max(1, wave);
	for (let index = thresholds.length - 1; index >= 0; index -= 1) {
		const threshold = thresholds[index];
		if (threshold !== undefined && perWaveDuration <= threshold) {
			return index + 1;
		}
	}
	return 1;
}

/** Wave clear times for five stars down to two; slower is one star. */
const WAVE_STAR_SECONDS = [120, 150, 180, 225] as const;

export function calculateWaveStars(
	mode: GameModeId,
	wave: number,
	durationSeconds: number,
	completed: boolean
): number {
	if (!completed || wave <= 0 || durationSeconds < 0) {
		return 0;
	}
	if (mode === "expedition") {
		return expeditionStars(wave);
	}
	const index = WAVE_STAR_SECONDS.findIndex(
		(seconds) => durationSeconds <= seconds
	);
	return index === -1 ? 1 : 5 - index;
}

export function ducksFromStars(stars: number): number {
	return Math.max(0, Math.min(5, Math.floor(stars)));
}
