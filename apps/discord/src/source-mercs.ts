import {
	ACHIEVEMENT_TIERS,
	ACHIEVEMENTS,
	getCasualProgression,
	halloweenBoss,
	parseShowcaseKey,
	type PrestigeState,
	type StatKey,
	wornTitleName,
} from "@renown/game-data";

import type {
	ClassLine,
	Merc,
	MercProfile,
	MercRank,
	MercStats,
	ShowcaseLine,
} from "./data";
import {
	type ApiReader,
	count,
	isRecord,
	readObject,
	text,
} from "./source-read";
import { classLabel, prettyId } from "./style";

// The public reads of one merc: rank, profile, stats and a class's line, from
// the API's public per-merc routes (the same answers the site's player pages
// read), plus the merc's standing on the level boards, which the server reads
// itself (apps/server/src/discord/standing.ts).

/** A known merc's standing on the career and season boards. */
export interface MercStanding extends Merc {
	/** Null when the merc is not on that board. */
	careerLevel: number | null;
	seasonLevel: number | null;
	careerPlace: number | null;
	seasonPlace: number | null;
	/** The country the merc shows, or null when none or hidden. */
	country: string | null;
}

/** The standing of a merc Renown knows, or null for one it does not. */
export type StandingReader = (steamId: string) => Promise<MercStanding | null>;

/** How many of a class's best weapons the class line lists. */
const CLASS_WEAPONS = 3;

function levelsPath(steamId: string): string {
	return `/api/renown/levels/player/${encodeURIComponent(steamId)}`;
}

function prestigeOf(value: unknown): PrestigeState | null {
	if (!isRecord(value)) {
		return null;
	}
	return {
		careerXp: count(value.careerXp),
		prestige: count(value.prestige),
		rank: count(value.rank),
		tier: Math.max(1, count(value.tier)),
		title: text(value.title) ?? "",
	};
}

/** A stat sheet's counts, numbers only. */
function statsOf(value: unknown): Partial<Record<StatKey, number>> {
	if (!isRecord(value)) {
		return {};
	}
	const out: Record<string, number> = {};
	for (const [key, raw] of Object.entries(value)) {
		if (typeof raw === "number" && Number.isFinite(raw)) {
			out[key] = raw;
		}
	}
	return out as Partial<Record<StatKey, number>>;
}

/** A merc's stat sheet: null before their first game on a Renown server. */
async function careerStats(
	api: ApiReader,
	steamId: string
): Promise<Partial<Record<StatKey, number>> | null | undefined> {
	const sheet = await readObject(
		api,
		`/api/renown/stats/player/${encodeURIComponent(steamId)}`
	);
	if (!sheet) {
		return undefined;
	}
	return sheet.updatedAt === null ? null : statsOf(sheet.career);
}

/** One showcase key as a line of text. */
export function showcaseLabel(key: string): string | null {
	const item = parseShowcaseKey(key);
	if (!item) {
		return null;
	}
	switch (item.kind) {
		case "boss":
			return `Boss defeated: ${halloweenBoss(item.bossId)?.name ?? prettyId(item.bossId)}`;
		case "coin": {
			const name = ACHIEVEMENTS.find(
				(entry) => entry.id === item.achievementId
			)?.name;
			const metal = ACHIEVEMENT_TIERS[item.tier]?.label ?? "";
			return `${metal} coin: ${name ?? prettyId(item.achievementId)}`.trim();
		}
		case "collector":
			return `Collector level ${item.level}`;
		case "grade":
			return `Season grade from level ${item.level}`;
		case "mastery":
			return `${classLabel(item.classId)} mastery, rank ${item.rank}`;
		case "medal":
			return item.badge;
		case "robot":
			return `Robot logged: ${prettyId(item.robotId)}`;
		case "service":
			return `Years of Service: ${item.years}`;
		case "spell":
			return `Spell: ${prettyId(item.spellId)}`;
		case "stamp":
			return `Map stamp: ${prettyId(item.mapId)}`;
	}
}

function showcaseOf(body: Record<string, unknown> | null): ShowcaseLine[] {
	const slots = Array.isArray(body?.slots) ? body.slots : [];
	return slots.flatMap((key) => {
		const label = typeof key === "string" ? showcaseLabel(key) : null;
		return label ? [{ label }] : [];
	});
}

export async function readMerc(
	standingOf: StandingReader,
	steamId: string
): Promise<Merc | null> {
	const standing = await standingOf(steamId);
	return standing ? { displayName: standing.displayName, steamId } : null;
}

export async function readRank(
	api: ApiReader,
	standingOf: StandingReader,
	merc: Merc
): Promise<MercRank | null> {
	const [levels, standing] = await Promise.all([
		readObject(api, levelsPath(merc.steamId)),
		standingOf(merc.steamId),
	]);
	const prestige = prestigeOf(levels?.prestige);
	if (!(levels && prestige && standing)) {
		return null;
	}
	const season = isRecord(levels.season) ? levels.season : {};
	return {
		...merc,
		careerLevel:
			standing.careerLevel ?? getCasualProgression(prestige.careerXp).level,
		careerPlace: standing.careerPlace,
		country: standing.country,
		prestige,
		seasonLevel: standing.seasonLevel ?? 0,
		seasonNumber:
			typeof season.seasonNumber === "number" ? season.seasonNumber : null,
		seasonPlace: standing.seasonPlace,
		starTitle: text(season.title) ?? "",
		stars: count(season.stars),
	};
}

export async function readProfile(
	api: ApiReader,
	standingOf: StandingReader,
	merc: Merc
): Promise<MercProfile | null> {
	const id = encodeURIComponent(merc.steamId);
	const [rank, levels, stats, cosmetics, showcase] = await Promise.all([
		readRank(api, standingOf, merc),
		readObject(api, levelsPath(merc.steamId)),
		careerStats(api, merc.steamId),
		readObject(api, `/api/renown/cosmetics/player/${id}`),
		readObject(api, `/api/renown/showcase/player/${id}`),
	]);
	if (!(rank && levels && cosmetics && showcase) || stats === undefined) {
		return null;
	}
	const equipped = isRecord(cosmetics.equipped) ? cosmetics.equipped : {};
	return {
		...merc,
		careerLevel: rank.careerLevel,
		country: rank.country,
		equippedTitle: wornTitleName({
			title: text(equipped.title),
			titleText: text(equipped.titleText),
		}),
		prestige: rank.prestige,
		seasonLevel: rank.seasonLevel,
		showcase: showcaseOf(showcase),
		stats,
		titles: Array.isArray(levels.titles)
			? levels.titles.filter(
					(title): title is string => typeof title === "string"
				)
			: [],
	};
}

export async function readStats(
	api: ApiReader,
	merc: Merc
): Promise<MercStats | null> {
	const stats = await careerStats(api, merc.steamId);
	return stats === undefined ? null : { ...merc, stats };
}

export async function readClassLine(
	api: ApiReader,
	merc: Merc,
	classId: string
): Promise<ClassLine | null> {
	const levels = await readObject(api, levelsPath(merc.steamId));
	const classes = Array.isArray(levels?.classes)
		? levels.classes.filter(isRecord)
		: null;
	if (!classes) {
		return null;
	}
	const entry = classes.find((line) => line.classId === classId);
	const weapons = Array.isArray(entry?.weapons)
		? entry.weapons.filter(isRecord)
		: [];
	return {
		...merc,
		classId,
		level: Math.max(1, count(entry?.level)),
		maxed: entry?.maxed === true,
		seconds: count(entry?.seconds),
		stats: statsOf(entry?.stats),
		weapons: weapons.slice(0, CLASS_WEAPONS).flatMap((weapon) => {
			const id = text(weapon.id);
			return id
				? [
						{
							id,
							level: Math.max(1, count(weapon.level)),
							strange: text(weapon.strange) ?? "",
						},
					]
				: [];
		}),
	};
}
