// The stat tiles of the profile hero: which stats a merc shows there, up to
// six, in their own order. A pick is only a key. The value is always read
// from the live stats, so a tile can never show an old number.
//
// A merc can pick every stat of the catalog (mvm-stats.ts), plus the record
// stats below that come from the timed boards (timer-api.ts).

import {
	formatStatFull,
	formatStatShort,
	isCatalogStatKey,
	STAT_CATALOG,
	STAT_GROUPS,
	statDefinition,
	statShownValue,
} from "./mvm-stats";
import type { TimerPlayer } from "./timer-api";
import { formatRunTime } from "./timer-records";

/** Most stats a merc shows in their profile hero. */
export const PROFILE_STAT_SLOTS = 6;

/** What the timed boards add to the stat catalog. */
export const PROFILE_RECORD_STATS = [
	{ id: "rankAllTime", label: "All-time rank" },
	{ id: "rankSeason", label: "Season rank" },
	{ id: "bestMissionTime", label: "Best mission time" },
	{ id: "worldRecords", label: "Records held" },
	{ id: "personalBests", label: "Personal bests" },
] as const;
type RecordStatKey = (typeof PROFILE_RECORD_STATS)[number]["id"];

const RECORD_LABELS = new Map<string, string>(
	PROFILE_RECORD_STATS.map((entry) => [entry.id, entry.label])
);

/** Shown when a merc picked nothing: what every MvM player knows. */
export const DEFAULT_PROFILE_STATS: readonly string[] = [
	"missionsCompleted",
	"wavesCleared",
	"robotsKilled",
	"giantsKilled",
	"tanksDestroyed",
	"damage",
];

/** Catalog labels that are too long for a small tile. */
const TILE_LABELS: Readonly<Record<string, string>> = {
	ammoFired: "Rounds fired",
	bestMissionTime: "Best time",
	bombCarriersKilled: "Bomb carriers",
	bossDamage: "Charged damage",
	buildingsBuilt: "Buildings built",
	buybackCredits: "Buyback credits",
	creditsCollected: "Credits",
	damage: "Damage",
	defendersDestroyed: "Defenders",
	flawlessVictories: "Flawless wins",
	gauntletBestDepth: "Gauntlet depth",
	giantsKilled: "Giants",
	healing: "Healing",
	markedForDeath: "Marked",
	medicRobotsKilled: "Medic robots",
	missionsCompleted: "Missions won",
	robotsKilled: "Robots",
	sentryBustersDestroyed: "Sentry Busters",
	shieldDamageBlocked: "Shield blocks",
	supportPoints: "Support points",
	tankDamage: "Tank damage",
	tanksDestroyed: "Tanks",
	teleportsProvided: "Teleports",
	timePlayedSeconds: "Hours played",
	topWaves: "A+ waves",
	uberchargesDeployed: "ÜberCharges",
	upgradeCredits: "Upgrade credits",
	wavesCleared: "Waves won",
};

export function isProfileStatKey(value: unknown): value is string {
	return (
		typeof value === "string" &&
		(RECORD_LABELS.has(value) || isCatalogStatKey(value))
	);
}

/** The picks of a list that exist, each once, the first six. */
export function cleanProfileStats(values: unknown): string[] {
	if (!Array.isArray(values)) {
		return [];
	}
	return [...new Set(values.filter(isProfileStatKey))].slice(
		0,
		PROFILE_STAT_SLOTS
	);
}

/** The full name of a stat a merc can pick. */
export function profileStatLabel(key: string): string {
	return RECORD_LABELS.get(key) ?? statDefinition(key)?.label ?? key;
}

export interface ProfileStatGroup {
	id: string;
	label: string;
	stats: readonly { id: string; label: string }[];
}

/** Every stat a merc can pick, records first, then by catalog group. */
export const PROFILE_STAT_CHOICES: readonly ProfileStatGroup[] = [
	{ id: "records", label: "Records", stats: PROFILE_RECORD_STATS },
	...STAT_GROUPS.map((group) => ({
		id: group.id,
		label: group.label,
		stats: STAT_CATALOG.filter((entry) => entry.group === group.id).map(
			(entry) => ({ id: entry.id, label: entry.label })
		),
	})),
];

/** The live numbers the tiles read. */
export interface ProfileStatSource {
	/** The career totals, or null while they are not known. */
	career: Readonly<Record<string, number>> | null;
	/** The merc on the timed boards, or null while that is not known. */
	records: Pick<
		TimerPlayer,
		"personalBests" | "ranking" | "seasonRanking"
	> | null;
}

export interface ProfileStatValue {
	/** The number behind it, to tell nothing from something. */
	amount: number;
	/** Every digit, or where the number comes from. */
	full: string;
	text: string;
}

function rankValue(place: number | undefined): ProfileStatValue | null {
	return place === undefined
		? null
		: {
				amount: place,
				full: `Rank ${formatStatFull(place)}`,
				text: `#${formatStatFull(place)}`,
			};
}

function countValue(amount: number): ProfileStatValue {
	return {
		amount,
		full: formatStatFull(amount),
		text: formatStatShort(amount),
	};
}

function recordValue(
	key: RecordStatKey,
	records: NonNullable<ProfileStatSource["records"]>
): ProfileStatValue | null {
	switch (key) {
		case "rankAllTime":
			return rankValue(records.ranking?.place);
		case "rankSeason":
			return rankValue(records.seasonRanking?.place);
		case "worldRecords":
			return countValue(records.ranking?.records ?? 0);
		case "personalBests":
			return countValue(records.personalBests.length);
		case "bestMissionTime": {
			const [first, ...rest] = records.personalBests;
			if (!first) {
				return null;
			}
			const best = rest.reduce(
				(fastest, run) => (run.timeMs < fastest.timeMs ? run : fastest),
				first
			);
			const text = formatRunTime(best.timeMs);
			return { amount: best.timeMs, full: `${text} on ${best.title}`, text };
		}
		default:
			return null;
	}
}

/** One stat's live value, or null when there is none to show. */
export function profileStatValue(
	key: string,
	source: ProfileStatSource
): ProfileStatValue | null {
	if (RECORD_LABELS.has(key)) {
		return source.records
			? recordValue(key as RecordStatKey, source.records)
			: null;
	}
	return source.career && isCatalogStatKey(key)
		? countValue(statShownValue(key, source.career[key]))
		: null;
}

export interface ProfileStatTile {
	/** The full name and number, for the tooltip and screen readers. */
	full: string;
	key: string;
	label: string;
	value: string;
}

function tilesOf(
	keys: readonly string[],
	source: ProfileStatSource,
	withZero: boolean
): ProfileStatTile[] {
	return keys.flatMap((key) => {
		const value = profileStatValue(key, source);
		if (!(value && (withZero || value.amount > 0))) {
			return [];
		}
		return [
			{
				full: `${profileStatLabel(key)}: ${value.full}`,
				key,
				label: TILE_LABELS[key] ?? profileStatLabel(key),
				value: value.text,
			},
		];
	});
}

/**
 * The tiles of a profile hero. A picked count shows even at 0; a picked rank
 * or time the merc does not have yet gives no tile. With nothing picked, or
 * nothing of it to show, the default set stands in, without its zeros.
 */
export function profileStatTiles(
	picks: readonly string[],
	source: ProfileStatSource
): ProfileStatTile[] {
	const picked = tilesOf(cleanProfileStats(picks), source, true);
	return picked.length > 0
		? picked
		: tilesOf(DEFAULT_PROFILE_STATS, source, false);
}

/** `keys` with the one at `index` moved by `step` places, if it can move. */
export function moveProfileStat(
	keys: readonly string[],
	index: number,
	step: -1 | 1
): string[] {
	const next = [...keys];
	const key = next[index];
	const other = next[index + step];
	if (key === undefined || other === undefined) {
		return next;
	}
	next[index] = other;
	next[index + step] = key;
	return next;
}

/** Reads GET /api/renown/profile/player/:steamId, or null when malformed. */
export function parseProfileStats(value: unknown): string[] | null {
	const picks = (value as { statDisplays?: unknown } | null)?.statDisplays;
	return Array.isArray(picks) ? cleanProfileStats(picks) : null;
}
