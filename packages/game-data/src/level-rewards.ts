// Level milestones and what they pay: the Locker items of class milestones,
// season stars and prestige, and the reward behind each milestone key the API
// keeps once paid. The level rules themselves are in levels.ts.

import {
	careerPrestige,
	classLevel,
	isLevelClass,
	LEVEL_CLASSES,
	LEVEL_DEFAULTS,
	type LevelTuning,
	levelClassLabel,
	PRESTIGE_MAX,
	prestigeTitle,
	STAR_TITLES,
	seasonStars,
	weaponLevel,
	weaponXp,
} from "./levels";
import type { WeaponCounts } from "./weapon-counters";

// ---------- Milestones and what they pay ----------
//
// Keys, kept by the API once paid:
//   prestige:<n>               Prestige I to VII
//   star:<season>:<n>          the nth star of a season
//   class:<classId>:<level>    a class milestone (10, 25, 50)
//   weapon-top:<weaponId>      a weapon at its top level

/** The Locker item a class milestone gives, by milestone index. */
export function classMilestoneItem(
	classId: string,
	index: number
): { id: string; kind: "banner" | "title"; name: string } | null {
	const label = levelClassLabel(classId);
	switch (index) {
		case 0:
			return {
				id: `banner-class-${classId}`,
				kind: "banner",
				name: `${label} Service Banner`,
			};
		case 1:
			return {
				id: `title-veteran-${classId}`,
				kind: "title",
				name: `Veteran ${label}`,
			};
		case 2:
			return {
				id: `title-${classId}-lifer`,
				kind: "title",
				name: `${label} Lifer`,
			};
		default:
			return null;
	}
}

export function starTitleItem(
	index: number
): { id: string; name: string } | null {
	const name = STAR_TITLES[index];
	return name
		? { id: `title-${name.toLowerCase().replace(/[^a-z]+/g, "-")}`, name }
		: null;
}

export function prestigeItemId(prestige: number): string {
	return `title-prestige-${prestige}`;
}

export type LevelRewardKind = "class" | "prestige" | "star" | "weapon";

/** What one milestone pays. */
export interface LevelReward {
	key: string;
	kind: LevelRewardKind;
	/** For chat and the site: "Prestige III", "Pyro level 25", "Star 3". */
	name: string;
	/** The title it gives, or "". */
	title: string;
	/** The Locker item it gives (a title or a banner), or null. */
	itemId: string | null;
	itemKind: "banner" | "title" | null;
	itemName: string;
	/** Paid by the game server. */
	shards: number;
	/** Australium bars, paid by the API into the wallet. */
	bars: number;
}

function reward(
	key: string,
	kind: LevelRewardKind,
	name: string,
	extra: Partial<LevelReward>
): LevelReward {
	return {
		bars: 0,
		itemId: null,
		itemKind: null,
		itemName: "",
		key,
		kind,
		name,
		shards: 0,
		title: "",
		...extra,
	};
}

/** What a milestone key pays, or null for a key the rules do not know. */
export function levelReward(
	key: string,
	tuning: LevelTuning = LEVEL_DEFAULTS
): LevelReward | null {
	const parts = key.split(":");
	if (parts[0] === "prestige" && parts.length === 2) {
		const prestige = Number(parts[1]);
		if (
			!(Number.isInteger(prestige) && prestige >= 1 && prestige <= PRESTIGE_MAX)
		) {
			return null;
		}
		const title = prestigeTitle(prestige);
		return reward(key, "prestige", title, {
			itemId: prestigeItemId(prestige),
			itemKind: "title",
			itemName: title,
			shards: tuning.prestigeShards,
			title,
		});
	}
	if (parts[0] === "star" && parts.length === 3) {
		const star = Number(parts[2]);
		if (
			!(Number.isInteger(star) && star >= 1 && /^\d{1,6}$/.test(parts[1] ?? ""))
		) {
			return null;
		}
		const index = tuning.starTitleAt.indexOf(star);
		const item = index >= 0 ? starTitleItem(index) : null;
		return reward(key, "star", `Season star ${star}`, {
			...(item
				? {
						itemId: item.id,
						itemKind: "title" as const,
						itemName: item.name,
						title: item.name,
					}
				: {}),
			bars: tuning.starBars,
			shards: tuning.starShards,
		});
	}
	if (parts[0] === "class" && parts.length === 3 && isLevelClass(parts[1])) {
		const level = Number(parts[2]);
		const index = tuning.classMilestones.indexOf(level);
		if (index < 0) {
			return null;
		}
		const item = classMilestoneItem(parts[1], index);
		return reward(key, "class", `${levelClassLabel(parts[1])} level ${level}`, {
			...(item
				? { itemId: item.id, itemKind: item.kind, itemName: item.name }
				: {}),
			shards: tuning.classMilestoneShards[index] ?? 0,
			title: item?.kind === "title" ? item.name : "",
		});
	}
	if (
		parts[0] === "weapon-top" &&
		parts.length === 2 &&
		/^[a-z0-9-]{1,64}$/.test(parts[1] ?? "")
	) {
		return reward(key, "weapon", `${parts[1]} level ${tuning.weaponMaxLevel}`, {
			bars: tuning.weaponTopBars,
		});
	}
	return null;
}

/** What a merc has reached, as the rules read it. */
export interface LevelStanding {
	careerXp: number;
	/** Season XP past level 100, this season. */
	seasonOvertimeXp: number;
	/** The season stars count in (0 when seasons keep their XP). */
	seasonKey: number;
	classXp: Readonly<Partial<Record<string, number>>>;
	weaponCounts: Readonly<Record<string, WeaponCounts>>;
}

/** Every milestone key a standing has reached, lowest first per track. */
export function levelKeysReached(
	standing: LevelStanding,
	tuning: LevelTuning = LEVEL_DEFAULTS
): string[] {
	const keys: string[] = [];
	const { prestige } = careerPrestige(standing.careerXp);
	for (let n = 1; n <= prestige; n++) {
		keys.push(`prestige:${n}`);
	}
	const { stars } = seasonStars(standing.seasonOvertimeXp, tuning);
	for (let n = 1; n <= stars; n++) {
		keys.push(`star:${Math.max(0, Math.floor(standing.seasonKey))}:${n}`);
	}
	for (const { id } of LEVEL_CLASSES) {
		const { level } = classLevel(standing.classXp[id] ?? 0, tuning);
		for (const at of tuning.classMilestones) {
			if (level >= at) {
				keys.push(`class:${id}:${at}`);
			}
		}
	}
	for (const [id, counts] of Object.entries(standing.weaponCounts)) {
		if (weaponLevel(weaponXp(counts, tuning), tuning).maxed) {
			keys.push(`weapon-top:${id}`);
		}
	}
	return keys;
}
