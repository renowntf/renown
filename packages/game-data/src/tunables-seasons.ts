// Season, Smissmas and bar rules with the admin tunables in force: the
// holiday's contracts and dates, bar earnings and prices, the season pass
// curve and the automated season schedule.

import { MAX_PASS_LEVELS } from "./season-pass";
import { SMISSMAS_CONTRACTS } from "./smissmas";
import type { TunableOverrides, TunableValues } from "./tunables-fields";
import { DEFAULT_TUNABLES } from "./tunables-sections";

/** The Smissmas season contracts with the goals in force. */
export function smissmasContractsWith(
	values: TunableValues = DEFAULT_TUNABLES
) {
	const goals = values.smissmas.contractGoals;
	return SMISSMAS_CONTRACTS.map((contract) => {
		const goal = goals[contract.id];
		return goal === undefined ? contract : { ...contract, goal };
	});
}

/**
 * Whether Smissmas is on at a moment: held on or off by an admin, or by its
 * dates (UTC days, both included).
 */
export function smissmasOn(
	values: TunableValues = DEFAULT_TUNABLES,
	now: Date | number = Date.now()
): boolean {
	const tuning = values.smissmas;
	if (tuning.theme === "on") {
		return true;
	}
	if (tuning.theme === "off") {
		return false;
	}
	const day = new Date(now).toISOString().slice(0, 10);
	return day >= tuning.startDate && day <= tuning.endDate;
}

/** Australium bars a merc earns in play (BAR_EARNINGS' shape), in force. */
export function barEarningsWith(values: TunableValues = DEFAULT_TUNABLES) {
	const tuning = values.cosmetics;
	return {
		careerLevel: tuning.careerLevel,
		chaosCrystal: tuning.chaosCrystal,
		dailyContract: tuning.dailyContract,
		dailyDuty: values.dailyDuty.punchBars,
		extraction: tuning.extraction,
		fiveStarClear: tuning.fiveStarClear,
		missionContract: tuning.missionContract,
		seasonContract: tuning.seasonContract,
		seasonLevel: tuning.seasonLevel,
		tenSeasonLevels: tuning.tenSeasonLevels,
		wave: tuning.wave,
		weeklyContract: tuning.weeklyContract,
	};
}

/** A catalog item's price in Australium bars, in force. */
export function cosmeticPriceWith(
	item: { id: string; source: { bars?: number; kind: string } },
	values: TunableValues = DEFAULT_TUNABLES
): number | undefined {
	if (item.source.kind !== "bars") {
		return undefined;
	}
	return values.cosmetics.prices[item.id] ?? item.source.bars;
}

/** The top level of a pass of `levels` levels, 1 to MAX_PASS_LEVELS. */
function passTop(levels: number): number {
	return Math.min(MAX_PASS_LEVELS, Math.max(1, Math.floor(levels)));
}

/**
 * Season XP needed to reach a pass level, on the curve in force, on a pass of
 * `levels` levels (`passLevelsOf` the season: the season config is the one
 * pass length, the tunables only set the curve).
 */
export function battlePassXpForLevelWith(
	level: number,
	levels: number,
	values: TunableValues = DEFAULT_TUNABLES
): number {
	const tuning = values.seasons;
	const safe = Math.min(passTop(levels), Math.max(1, Math.floor(level)));
	const early = Math.min(safe, tuning.passLateFrom) - 1;
	const late = Math.max(0, safe - tuning.passLateFrom);
	return early * tuning.passEarlyXp + late * tuning.passLateXp;
}

/** battlePassProgress, on the curve in force, on a pass of `levels` levels. */
export function battlePassProgressWith(
	seasonXp: number,
	levels: number,
	values: TunableValues = DEFAULT_TUNABLES
) {
	const top = passTop(levels);
	const xpTotal = Number.isFinite(seasonXp)
		? Math.max(0, Math.floor(seasonXp))
		: 0;
	let level = 1;
	while (
		level < top &&
		battlePassXpForLevelWith(level + 1, top, values) <= xpTotal
	) {
		level++;
	}
	if (level === top) {
		return { level, xpForLevel: 0, xpIntoLevel: 0, xpToNext: 0 };
	}
	const floor = battlePassXpForLevelWith(level, top, values);
	const next = battlePassXpForLevelWith(level + 1, top, values);
	return {
		level,
		xpForLevel: next - floor,
		xpIntoLevel: xpTotal - floor,
		xpToNext: next - xpTotal,
	};
}

/**
 * The automated season schedule in force, for resolveSeason. `monthThemes`
 * is there only when an admin set it, so a season with no theme of its own
 * still dresses by its name and month as before.
 */
export interface SeasonScheduleTuning {
	lengthMonths: number;
	monthNames: readonly string[];
	monthThemes?: readonly string[];
	startDay: number;
}

export function seasonScheduleWith(
	values: TunableValues = DEFAULT_TUNABLES,
	overrides?: TunableOverrides | null
): SeasonScheduleTuning {
	const tuning = values.seasons;
	return {
		lengthMonths: tuning.lengthMonths,
		monthNames: tuning.monthNames,
		...(overrides?.seasons?.monthThemes
			? { monthThemes: tuning.monthThemes }
			: {}),
		startDay: tuning.startDay,
	};
}
