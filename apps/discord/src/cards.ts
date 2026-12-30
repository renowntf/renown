import { COSMETIC_SLOTS, cosmeticItem } from "@renown/game-data";

import type {
	BoardQuery,
	BoardRow,
	ClassLine,
	LockerView,
	MercProfile,
	MercRank,
	MercStats,
} from "./data";
import { wornName } from "./locker-embeds";
import {
	classLabel,
	formatHours,
	formatNumber,
	formatValue,
	ordinal,
	prettyId,
	withoutColorTags,
} from "./style";

// The pictures the bot answers with: one card per answer, in the site's share
// card look (apps/web/src/lib/og.tsx draws it at renown.tf/discord/card).
// Plain data in, plain words out: the card is drawn as an image, so nothing
// here is Discord markdown and a merc's name can never format or mention.

export interface CardStat {
	label: string;
	value: string;
}

export interface CardRow {
	/** Two letters, shown beside the name. */
	country?: string;
	name: string;
	place: number;
	value: string;
}

/** What one card shows. apps/web reads the same shape. */
export interface Card {
	kicker: string;
	/** One or two short lines under the title. */
	lines?: string[];
	/** A PNG from the site's public folder, beside the title. */
	portrait?: string;
	/** A board's top 10. */
	rows?: CardRow[];
	/** Up to four plates along the bottom. */
	stats?: CardStat[];
	title: string;
}

const CONTROL = /[\p{Cc}\p{Cf}]/gu;

/** Text as a card shows it: one line, no control characters, clipped. */
export function cardText(text: string, max = 48): string {
	const flat = withoutColorTags(text)
		.replace(/\s+/g, " ")
		.replace(CONTROL, "")
		.trim();
	return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

function lines(...entries: (string | null | undefined | false)[]): string[] {
	return entries
		.filter((entry): entry is string => Boolean(entry))
		.map((entry) => cardText(entry, 64))
		.slice(0, 2);
}

/** The second line of a profile: its showcase, else its first titles, else
 *  no line at all, so a new merc's card shows only what they have. */
function shelfLine(
	showcase: readonly string[],
	titles: readonly string[]
): string | null {
	if (showcase.length > 0) {
		return `Showcase: ${showcase.join(", ")}`;
	}
	return titles.length > 0 ? `Titles: ${titles.slice(0, 3).join(", ")}` : null;
}

/** The Casual tier badge, as a public path; tier 1 has no art. */
export function tierArt(tier: number): string | undefined {
	const known = Math.min(8, Math.floor(tier));
	return known >= 2 ? `/assets/tf2/casual-tier${known}.png` : undefined;
}

function classArt(classId: string): string {
	return `/assets/tf2/class-${classId}.png`;
}

/** The boards a merc has a place on, or nothing: an unranked merc gets no
 *  line rather than a row of "not ranked". */
function placesLine(
	season: string,
	careerPlace: number | null,
	seasonPlace: number | null
): string | null {
	const places = [
		careerPlace ? `career ${ordinal(careerPlace)}` : null,
		seasonPlace ? `${season} ${ordinal(seasonPlace)}` : null,
	].filter((place): place is string => place !== null);
	return places.length > 0 ? `Board places: ${places.join(", ")}` : null;
}

export function rankCard(rank: MercRank): Card {
	const season =
		rank.seasonNumber === null ? "Season" : `Season ${rank.seasonNumber}`;
	// "Prestige VII" already says which prestige: the card names it once, and
	// the tier number stays out (the badge beside the title shows the tier).
	const prestige = rank.prestige.title;
	return {
		kicker: rank.country ? `Rank | ${rank.country}` : "Rank",
		lines: lines(
			`Rank ${formatNumber(rank.prestige.rank)}${prestige ? `, ${prestige}` : ""}`,
			placesLine(season, rank.careerPlace, rank.seasonPlace)
		),
		portrait: tierArt(rank.prestige.tier),
		stats: [
			{ label: "Career level", value: formatNumber(rank.careerLevel) },
			{ label: `${season} level`, value: formatNumber(rank.seasonLevel) },
			// A merc without stars gets no stars chip rather than an empty one.
			...(rank.stars > 0
				? [
						{
							label: rank.starTitle ? cardText(rank.starTitle, 20) : "Stars",
							value: `${formatNumber(rank.stars)} ★`,
						},
					]
				: []),
		],
		title: cardText(rank.displayName, 32),
	};
}

export function profileCard(profile: MercProfile): Card {
	const showcase = profile.showcase.slice(0, 2).map((line) => line.label);
	const stats: CardStat[] = [
		{ label: "Career level", value: formatNumber(profile.careerLevel) },
		{ label: "Season level", value: formatNumber(profile.seasonLevel) },
	];
	if (profile.stats) {
		stats.push(
			{
				label: "Robots destroyed",
				value: formatNumber(profile.stats.robotsKilled ?? 0),
			},
			{
				label: "Missions",
				value: formatNumber(profile.stats.missionsCompleted ?? 0),
			}
		);
	} else if (profile.titles.length > 0) {
		stats.push({ label: "Titles", value: formatNumber(profile.titles.length) });
	}
	return {
		kicker: profile.country ? `Profile | ${profile.country}` : "Profile",
		lines: lines(
			profile.equippedTitle
				? `"${profile.equippedTitle}"${profile.prestige.title ? `, ${profile.prestige.title}` : ""}`
				: profile.prestige.title,
			shelfLine(showcase, profile.titles)
		),
		portrait: tierArt(profile.prestige.tier),
		stats,
		title: cardText(profile.displayName, 32),
	};
}

export function statsCard(merc: MercStats): Card {
	const title = cardText(merc.displayName, 32);
	if (!merc.stats) {
		return {
			kicker: "MvM stats",
			lines: ["No games on a Renown server yet."],
			title,
		};
	}
	const { stats } = merc;
	const count = (key: keyof typeof stats) => formatNumber(stats[key] ?? 0);
	return {
		kicker: "MvM stats",
		lines: lines(
			`Giants ${count("giantsKilled")}, tanks ${count("tanksDestroyed")}, Sentry Busters ${count("sentryBustersDestroyed")}`,
			`Waves cleared ${count("wavesCleared")}, missions ${count("missionsCompleted")}, revives ${count("revives")}`
		),
		stats: [
			{ label: "Robots destroyed", value: count("robotsKilled") },
			{ label: "Damage", value: count("damage") },
			{ label: "Best wave", value: count("bestWave") },
			{
				label: "Time played",
				value: formatHours(stats.timePlayedSeconds ?? 0),
			},
		],
		title,
	};
}

const CLASS_STATS: readonly { key: string; label: string }[] = [
	{ key: "kills", label: "Robots destroyed" },
	{ key: "giants", label: "Giants" },
	{ key: "tankDamage", label: "Tank damage" },
	{ key: "healing", label: "Healing" },
	{ key: "headshots", label: "Headshots" },
	{ key: "backstabs", label: "Backstabs" },
	{ key: "crits", label: "Crit kills" },
	{ key: "busters", label: "Sentry Busters" },
	{ key: "charges", label: "Charges" },
	{ key: "clears", label: "Clears" },
];

export function classCard(line: ClassLine): Card {
	const [best] = line.weapons;
	const counted = CLASS_STATS.filter((stat) => (line.stats[stat.key] ?? 0) > 0)
		.slice(0, 2)
		.map((stat) => ({
			label: stat.label,
			value: formatNumber(line.stats[stat.key] ?? 0),
		}));
	return {
		kicker: classLabel(line.classId),
		lines: lines(
			best
				? `Best weapon: ${prettyId(best.id)}, Lv ${best.level}${best.strange ? `, ${best.strange}` : ""}`
				: "No weapon levels yet"
		),
		portrait: classArt(line.classId),
		stats: [
			{
				label: line.maxed ? "Level (max)" : "Level",
				value: formatNumber(line.level),
			},
			{ label: "Time played", value: formatHours(line.seconds) },
			...counted,
		],
		title: cardText(line.displayName, 32),
	};
}

/** A board with at least one row: its top 10. */
export function boardCard(
	query: BoardQuery,
	title: string,
	rows: readonly BoardRow[]
): Card {
	const [leader] = rows;
	const classId = leader?.classId ?? query.classId;
	return {
		kicker: query.country ? `Leaderboard | ${query.country}` : "Leaderboard",
		...(classId ? { portrait: classArt(classId) } : {}),
		rows: rows.slice(0, 10).map((row) => ({
			name: cardText(row.displayName, 24),
			place: row.place,
			value: formatValue(row.value, row.unit),
			...(row.country ? { country: row.country.toUpperCase() } : {}),
		})),
		title: cardText(title, 40),
	};
}

export function lockerCard(view: LockerView): Card {
	const earned = view.earned.flatMap((id) => {
		const item = cosmeticItem(id);
		return item ? [item] : [];
	});
	const worn = COSMETIC_SLOTS.flatMap((slot) => {
		const item = cosmeticItem(view.equipped[slot]);
		return item ? [wornName(item, view.equipped)] : [];
	});
	const kinds = (...wanted: string[]) =>
		formatNumber(earned.filter((item) => wanted.includes(item.kind)).length);
	return {
		kicker: "Locker",
		lines: lines(
			worn.length > 0
				? `Wearing ${worn.slice(0, 3).join(", ")}`
				: "Stock look: nothing equipped",
			earned.length === 0 ? "Nothing earned yet. Play a mission!" : null
		),
		stats: [
			{ label: "Earned", value: formatNumber(earned.length) },
			{ label: "Hats", value: kinds("hat", "unusual") },
			{ label: "Titles", value: kinds("title") },
		],
		title: cardText(view.displayName, 32),
	};
}
