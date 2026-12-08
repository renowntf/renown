// Building a season's pass: one plan lays a theme's items on the season's
// levels, free column and premium column, with the season's own reward ids.
// A theme has items for levels 1 to 50; a level the theme has no item for
// pays metal, and the last level holds the headline reward.

import { isoDay, MONTH_NAMES } from "./lib/calendar";
import { parseIsoDay } from "./lib/utc-days";
import {
	BATTLE_PASS_MILESTONE_EVERY,
	type BattlePassDefinition,
	type BattlePassQuality,
	type BattlePassReward,
	type BattlePassRewardKind,
	type BattlePassSeason,
	type BattlePassThemeId,
	type BattlePassTrack,
	passLevelsOf,
} from "./season-pass";
import { battlePassSeasonEnd, battlePassThemeOf } from "./season-pass-dates";
import type { ItemSpec, ThemeSpec } from "./season-pass-theme-spec";
import { SCREAM_FORTRESS, SMISSMAS } from "./season-pass-themes-events";
import { FOUNDRY, SUMMER } from "./season-pass-themes-year";

const THEMES: Readonly<Record<BattlePassThemeId, ThemeSpec>> = {
	foundry: FOUNDRY,
	"scream-fortress": SCREAM_FORTRESS,
	smissmas: SMISSMAS,
	summer: SUMMER,
};

const DEFAULT_DETAILS: Readonly<Record<BattlePassRewardKind, string>> = {
	banner: "The header image of your profile card.",
	casualBadge: "A TF2 Casual badge shell for your profile.",
	contractReroll: "Swap one open daily contract for another.",
	emote: "A sticker drawn for Renown, for the lobby and squad chat.",
	frame: "A ring around your avatar.",
	hat: "A real TF2 hat on your avatar and on your merc in the server. Earned, never sold.",
	metal: "Metal for the Mann Co. Catalog.",
	nameplate: "A strip behind your name on the boards and squad lists.",
	noisemaker: "Plays for your squad when you join the queue or the server.",
	paint: "A name colour for your profile, the boards and chat.",
	pose: "One moment of a real TF2 animation, for your avatar.",
	profileEffect: "Plays across your card when someone opens your profile.",
	sheen: "A killstreak sheen on your weapon in the server. Looks only.",
	stamp: "A stamp for the Collector's Book.",
	title: "A title under your name on your profile card and in chat.",
	unusual: "An unusual effect behind your hat.",
};

const SCRAP_LABELS: Readonly<Record<number, string>> = {
	1: "Scrap Metal",
	2: "2 Scrap Metal",
	3: "Reclaimed Metal",
	9: "Refined Metal",
};

function slug(text: string): string {
	return text
		.toLowerCase()
		.replace(/['’!.,]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

interface Slot {
	amount?: number;
	item: ItemSpec;
	/** True for things that do not age and are not catalog items. */
	plain?: boolean;
}

function metal(scrap: number): Slot {
	return {
		amount: scrap,
		item: {
			key: `metal-${scrap}`,
			kind: "metal",
			label: SCRAP_LABELS[scrap] ?? `${scrap} Scrap Metal`,
		},
		plain: true,
	};
}

function reroll(): Slot {
	return {
		amount: 1,
		item: {
			key: "contract-reroll",
			kind: "contractReroll",
			label: "Contract Reroll",
		},
		plain: true,
	};
}

/**
 * What the free column holds at a level. One plan for every theme:
 * - x1, x7: a Scrap; x4, x8: 2 Scrap
 * - x2: a Collector's stamp; x3: a title; x6: an emote; x9: an extra
 * - x5: Reclaimed Metal on even tens, a Contract Reroll on odd tens
 * - x0: the theme's milestone item and a Refined Metal
 * - the last level: the headline items and a Refined Metal
 * A stamp, title, emote, extra or milestone the theme does not have (levels
 * after 50) is a Scrap, or the Refined Metal alone.
 */
function freeSlots(spec: ThemeSpec, level: number, last: number): Slot[] {
	const decade = Math.floor((level - 1) / 10);
	const position = level % 10;
	switch (position) {
		case 0: {
			if (level === last) {
				return [...spec.headline.map((item) => ({ item })), metal(9)];
			}
			const milestone = spec.milestones[decade];
			return milestone ? [{ item: milestone }, metal(9)] : [metal(9)];
		}
		case 1:
		case 7:
			return [metal(1)];
		case 4:
		case 8:
			return [metal(2)];
		case 2: {
			const name = spec.stamps[decade];
			if (name === undefined) {
				return [metal(1)];
			}
			return [
				{
					item: {
						detail: `A ${spec.name} stamp for the Collector's Book.`,
						key: `stamp-${slug(name)}`,
						kind: "stamp",
						label: `${name} stamp`,
					},
				},
			];
		}
		case 3: {
			const title = spec.titles[decade];
			if (title === undefined) {
				return [metal(1)];
			}
			return [
				{ item: { key: `title-${slug(title)}`, kind: "title", label: title } },
			];
		}
		case 5:
			return [decade % 2 === 0 ? metal(3) : reroll()];
		case 6: {
			const emote = spec.emotes[decade];
			if (emote === undefined) {
				return [metal(1)];
			}
			return [
				{ item: { key: `emote-${slug(emote)}`, kind: "emote", label: emote } },
			];
		}
		default: {
			const extra = spec.extras[decade];
			return extra ? [{ item: extra }] : [metal(1)];
		}
	}
}

/** Every fifth level the theme has an item for holds one premium item. */
function premiumSlots(spec: ThemeSpec, level: number): Slot[] {
	const item = level % 5 === 0 ? spec.premium[level / 5 - 1] : undefined;
	return item ? [{ item }] : [];
}

/**
 * The catalog id a pass item pays. A killstreak sheen is the catalog's own
 * item (its key is that id, cosmetics/weapons.ts), so a claimed sheen is the
 * one a merc could also buy with metal; the rest are the pass's own items.
 */
function cosmeticIdOf(theme: BattlePassThemeId, item: ItemSpec): string {
	if (item.cosmeticId) {
		return item.cosmeticId;
	}
	return item.kind === "sheen" ? item.key : `pass-${theme}-${item.key}`;
}

function buildReward(
	theme: BattlePassThemeId,
	spec: ThemeSpec,
	seasonId: string,
	level: number,
	track: BattlePassTrack,
	slot: Slot,
	last: number
): BattlePassReward {
	const { item } = slot;
	const milestone = level % BATTLE_PASS_MILESTONE_EVERY === 0;
	const headline = level === last && track === "free" && !slot.plain;
	let quality: BattlePassQuality = slot.plain ? "unique" : spec.quality;
	if (item.quality) {
		quality = item.quality;
	}
	const reward: BattlePassReward = {
		cosmeticId: slot.plain ? null : cosmeticIdOf(theme, item),
		detail: item.detail ?? DEFAULT_DETAILS[item.kind],
		headline,
		id: `${seasonId}-${track}-${level}-${item.key}`,
		kind: item.kind,
		label: item.label,
		level,
		milestone,
		origin: item.origin ?? "renown",
		quality,
		season: slot.plain ? null : seasonId,
		track,
	};
	if (slot.amount !== undefined) {
		reward.amount = slot.amount;
	}
	if (item.look) {
		reward.look = item.look;
	}
	if (item.colors) {
		reward.colors = item.colors;
	}
	if (item.image) {
		reward.image = item.image;
	}
	if (item.classes) {
		reward.classes = item.classes;
	}
	return reward;
}

/**
 * The pass of a season. The theme comes from the season's theme setting, or
 * from the month it starts in; `options.theme` overrides both (the API says
 * which theme it pays out).
 */
export function passForSeason(
	season: BattlePassSeason,
	options: { theme?: BattlePassThemeId } = {}
): BattlePassDefinition {
	const theme =
		options.theme ??
		battlePassThemeOf(season.theme, season.startDate, season.label);
	const spec = THEMES[theme];
	const levels = passLevelsOf(season);
	const rewards: BattlePassReward[] = [];
	for (let level = 1; level <= levels; level++) {
		for (const slot of freeSlots(spec, level, levels)) {
			rewards.push(
				buildReward(theme, spec, season.id, level, "free", slot, levels)
			);
		}
		for (const slot of premiumSlots(spec, level)) {
			rewards.push(
				buildReward(theme, spec, season.id, level, "premium", slot, levels)
			);
		}
	}
	const start = parseIsoDay(season.startDate);
	const eventName =
		theme === "smissmas" || theme === "scream-fortress"
			? spec.name
			: MONTH_NAMES[start?.getUTCMonth() ?? 0];
	const label =
		season.label ??
		`Season ${season.number} · ${eventName} ${start?.getUTCFullYear() ?? ""}`.trim();
	return {
		art: spec.art,
		endDate: battlePassSeasonEnd(season),
		label,
		levels,
		name: spec.name,
		rewards,
		seasonId: season.id,
		seasonNumber: season.number,
		startDate: start ? isoDay(start) : season.startDate,
		tagline: spec.tagline,
		theme,
	};
}

/**
 * The rewards a merc at `level` has earned: every free reward up to it, and
 * the premium ones too when they have the premium column (Renown Plus).
 */
export function passRewardsUpTo(
	pass: Pick<BattlePassDefinition, "levels" | "rewards">,
	level: number,
	options: { premium?: boolean } = {}
): BattlePassReward[] {
	const reached = Math.min(pass.levels, Math.max(0, Math.floor(level)));
	return pass.rewards.filter(
		(reward) =>
			reward.level <= reached &&
			(reward.track === "free" || options.premium === true)
	);
}

/** The rewards at one level of one column. */
export function passRewardsAt(
	pass: Pick<BattlePassDefinition, "rewards">,
	level: number,
	track: BattlePassTrack
): BattlePassReward[] {
	return pass.rewards.filter(
		(reward) => reward.level === level && reward.track === track
	);
}

/** The headline reward: the free items on the last level, metal left out. */
export function passHeadline(
	pass: Pick<BattlePassDefinition, "rewards">
): BattlePassReward[] {
	return pass.rewards.filter((reward) => reward.headline);
}
