// Rules across the fields of a tunable section, checked on the effective
// values: star days apart and on the card, streaks that go up, team sizes
// in order, a grade split of 100 and so on. Internal to tunables-values.ts.

import type { LevelTuning } from "./levels";
import type { TunableSectionId, TunableValues } from "./tunables-fields";

/** Rules across the fields of a section, on the effective values. */
export function sectionProblem(
	id: TunableSectionId,
	values: TunableValues
): string | undefined {
	switch (id) {
		case "streakRewards": {
			const days = values.streakRewards;
			const list = [
				days.reclaimedDay,
				days.rerollDay,
				days.boostDay,
				days.slipDay,
				days.bannerDay,
				days.refinedDay,
			];
			if (new Set(list).size !== list.length) {
				return "Tunable streakRewards: two star rewards on the same day";
			}
			if (list.some((day) => day >= values.dailyDuty.cardDays)) {
				return "Tunable streakRewards: every star day must come before the last day of the card";
			}
			return undefined;
		}
		case "dailyDuty":
			return sectionProblem("streakRewards", values);
		case "recruitment":
			return risesWithin(values.recruitment.streakDays)
				? undefined
				: "Tunable recruitment.streakDays must go up";
		case "party": {
			const party = values.party;
			if (party.stockTeamSize > party.bigSquadTeamSize) {
				return "Tunable party.stockTeamSize cannot exceed party.bigSquadTeamSize";
			}
			if (party.eliteMinPlayers > party.eliteMaxPlayers) {
				return "Tunable party.eliteMinPlayers cannot exceed party.eliteMaxPlayers";
			}
			return undefined;
		}
		case "seasons":
			return values.seasons.passLateFrom > values.seasons.passLevels + 1
				? "Tunable seasons.passLateFrom cannot be past the last pass level"
				: undefined;
		case "robotTiers": {
			const tiers = values.robotTiers;
			if (tiers.gradeSplit.reduce((sum, share) => sum + share, 0) !== 100) {
				return "Tunable robotTiers.gradeSplit must add up to 100";
			}
			if (tiers.perMilleStart > tiers.perMilleCap) {
				return "Tunable robotTiers.perMilleStart cannot exceed robotTiers.perMilleCap";
			}
			return new Set(tiers.modes).size === tiers.modes.length
				? undefined
				: "Tunable robotTiers.modes names a mode twice";
		}
		case "smissmas":
			return values.smissmas.endDate < values.smissmas.startDate
				? "Tunable smissmas.endDate must be on or after smissmas.startDate"
				: undefined;
		case "levels":
			return levelsProblem(values.levels);
		default:
			return undefined;
	}
}

/** Every entry above the one before it and at most `top`. */
function risesWithin(
	list: readonly number[],
	top = Number.MAX_SAFE_INTEGER
): boolean {
	return list.every(
		(entry, index) =>
			entry <= top && (index === 0 || entry > (list[index - 1] ?? 0))
	);
}

function levelsProblem(levels: LevelTuning): string | undefined {
	if (!risesWithin(levels.classStepLevels, levels.classMaxLevel)) {
		return "Tunable levels.classStepLevels must go up and stay within the top class level";
	}
	if (!risesWithin(levels.classMilestones, levels.classMaxLevel)) {
		return "Tunable levels.classMilestones must go up and stay within the top class level";
	}
	if (!risesWithin(levels.weaponRings, levels.weaponMaxLevel)) {
		return "Tunable levels.weaponRings must go up and stay within the top weapon level";
	}
	return risesWithin(levels.starTitleAt)
		? undefined
		: "Tunable levels.starTitleAt must go up";
}
