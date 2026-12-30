// Titles: Strange ranks, season medals and Australium coins, class and charged
// robot mastery and Collector milestones, then the earned titles of titles-earned.ts,
// the ones bars buy (titles-sold.ts) and the one a merc writes (titles-custom.ts).

import { CHARGE_MASTERY } from "../charge-mastery";
import { GRAND_MASTERY_TITLE_ID, masterTitleId } from "../class-mastery";
import {
	coin,
	contract,
	earned,
	free,
	kebab,
	MASTERY_CLASSES,
} from "./builders";
import { ROBOTS_PER_STRANGE_KILL, STRANGE_RANKS } from "./strange-ranks";
import { customTitle } from "./titles-custom";
import { earnedTitles } from "./titles-earned";
import { soldTitles } from "./titles-sold";
import type { CosmeticEarnRule, CosmeticItem } from "./types";

const strangeTitles: CosmeticItem[] = STRANGE_RANKS.map(([kills, name]) => {
	const robots = kills * ROBOTS_PER_STRANGE_KILL;
	return {
		blurb:
			kills === 0
				? "Every merc starts here."
				: `${kills.toLocaleString("en-US")} Strange kills (${robots.toLocaleString("en-US")} robots destroyed).`,
		id: `title-strange-${kebab(name)}`,
		kind: "title",
		name,
		quality: "strange",
		source:
			kills === 0
				? free
				: earned(`Destroy ${robots.toLocaleString("en-US")} robots`, {
						count: robots,
						stat: "robotsKilled",
						type: "stat",
					}),
	};
});

/** The season medals: season contract id, and the title the medal pays. */
const SEASON_MEDALS: readonly [string, string][] = [
	["season-kill-feed", "Killfeed Regular"],
	["season-big-targets", "Giant Slayer"],
	["season-tank-buster", "Tank Buster"],
	["season-sentry-cleanup", "Nest Breaker"],
	["season-buster-duty", "Buster Control"],
	["season-hatch-guardian", "Hatch Guardian"],
	["season-field-medic", "Field Medic"],
	["season-heavy-hitter", "Heavy Hitter"],
	["season-boss-breaker", "Boss Breaker"],
	["season-precision", "Clean Sightlines"],
	["season-backstab-bulletin", "Backstab Bulletin"],
	["season-revival-line", "Hold the Line"],
	["season-credit-runner", "Credit Runner"],
	["season-assist-count", "Team Player"],
	["season-rough-day", "Rough Day"],
	["season-engineer-shift", "Engineer Shift"],
	["season-wave-sweep", "Wave Sweep"],
	["season-final-score", "Season Finisher"],
];

/** Achievement coins: id and the title the Australium coin pays. */
const COIN_TITLES: readonly [string, string, string][] = [
	["scrap-merchant", "Scrap Merchant", "Scrap Baron"],
	["giant-slayer", "Giant Slayer", "Giant Slayer"],
	["tank-buster", "Tank Buster", "Tank Buster"],
	["buster-control", "Buster Control", "Bomb Disposal"],
	["boss-breaker", "Boss Breaker", "Kingmaker"],
	["heavy-hitter", "Heavy Hitter", "Heavy Hitter"],
	["clean-sightlines", "Clean Sightlines", "Sightline Keeper"],
	["backstab-bulletin", "Backstab Bulletin", "Gray Mann's Nightmare"],
	["nest-breaker", "Nest Breaker", "Nest Breaker"],
	["hatch-guardian", "Hatch Guardian", "Hatch Guardian"],
	["field-medic", "Field Medic", "Field Medic"],
	["second-wind", "Second Wind", "Second Wind"],
	["team-player", "Team Player", "Team Player"],
	["engineer-shift", "Engineer Shift", "Site Foreman"],
	["rough-day", "Rough Day", "Iron Lung"],
	["mission-accomplished", "Mission Accomplished", "Decorated Veteran"],
	["wave-sweep", "Wave Sweep", "Wave Breaker"],
	["credit-runner", "Credit Runner", "Payroll"],
	["deep-diver", "Deep Diver", "Deep Diver"],
	["get-out-alive", "Get Out Alive", "Escape Artist"],
	["haul-of-fame", "Haul of Fame", "Haul of Famer"],
	["duck-hunter", "Star Hunter", "Star Hunter"],
	["shift-worker", "Shift Worker", "Lifer"],
	["career-merc", "Career Merc", "Career Merc"],
	["robot-spotter", "Robot Spotter", "Robot Spotter"],
	["tour-of-duty", "Tour of Duty", "Tour Veteran"],
	["stamp-collector", "Stamp Collector", "Philatelist"],
	["spellbound", "Spellbound", "Spellbound"],
	["decorated", "Decorated", "Medal Rack"],
];

/**
 * Medal titles and Australium coin titles. A name both pay is one title,
 * earned either way.
 */
function medalAndCoinTitles(): CosmeticItem[] {
	const byName = new Map<string, { coin?: [string, string]; medal?: string }>();
	for (const [contractId, name] of SEASON_MEDALS) {
		byName.set(name, { ...byName.get(name), medal: contractId });
	}
	for (const [achievementId, coinName, title] of COIN_TITLES) {
		byName.set(title, {
			...byName.get(title),
			coin: [achievementId, coinName],
		});
	}
	return [...byName].map(([name, from]): CosmeticItem => {
		const rules: CosmeticEarnRule[] = [];
		const how: string[] = [];
		if (from.medal) {
			rules.push(contract(from.medal));
			how.push(`${name} season medal`);
		}
		if (from.coin) {
			rules.push(coin(from.coin[0]));
			how.push(`${from.coin[1]} coin, Australium`);
		}
		const rule: CosmeticEarnRule =
			rules.length === 1 && rules[0] ? rules[0] : { rules, type: "anyOf" };
		return {
			blurb: from.medal
				? `Comes with the ${name} season medal.`
				: `Comes with the Australium ${from.coin?.[1] ?? name} coin.`,
			id: `title-${kebab(name)}`,
			kind: "title",
			name,
			quality: from.medal ? "unique" : "strange",
			source: earned(how.join(", or the "), rule),
		};
	});
}

const masteryTitles: CosmeticItem[] = [
	...MASTERY_CLASSES.map(
		([classId, label]): CosmeticItem => ({
			blurb: `Rank V of ${label} mastery.`,
			id: masterTitleId(classId),
			kind: "title",
			name: `${label} Master`,
			quality: "unique",
			source: earned(`${label} mastery, Rank V`, {
				class: classId,
				rank: 5,
				type: "classMastery",
			}),
		})
	),
	{
		blurb: "All nine classes mastered.",
		id: GRAND_MASTERY_TITLE_ID,
		kind: "title",
		name: "Grand Mercenary",
		quality: "unique",
		source: earned("Master all nine classes", {
			class: "grand",
			rank: 1,
			type: "classMastery",
		}),
	},
	// The charged robot tiers' ranks are kept beside the classes', so the same
	// rule reads them (charge-mastery.ts).
	...CHARGE_MASTERY.map(
		({ id, label }): CosmeticItem => ({
			blurb: `Rank V of ${label} robot mastery.`,
			id: masterTitleId(id),
			kind: "title",
			name: `${label} Master`,
			quality: "unique",
			source: earned(`${label} robot mastery, Rank V`, {
				class: id,
				rank: 5,
				type: "classMastery",
			}),
		})
	),
];

/** Collector level milestones and their titles. */
const COLLECTOR_TITLES: readonly [number, string][] = [
	[5, "Pack Rat"],
	[10, "Hoarder"],
	[20, "Curator"],
	[30, "Archivist"],
	[40, "Connoisseur"],
	[50, "Mann Co. Collector"],
];

const collectorTitles: CosmeticItem[] = COLLECTOR_TITLES.map(
	([level, name]) => ({
		blurb: `Collector level ${level} in the Collector's Book.`,
		id: `title-${kebab(name)}`,
		kind: "title",
		name,
		quality: "collectors",
		source: earned(`Collector level ${level}`, {
			level,
			type: "collectorLevel",
		}),
	})
);

/** Every title of the catalog, in catalog order. */
export const titles: CosmeticItem[] = [
	...strangeTitles,
	...medalAndCoinTitles(),
	...masteryTitles,
	...collectorTitles,
	...earnedTitles,
	...soldTitles,
	customTitle,
];
