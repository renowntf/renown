// The profile showcase: up to six things a merc chooses to show off, from
// everything they have earned. Each slot holds one key, and a key describes
// its item on its own, so any page can draw another merc's showcase from the
// keys alone:
//
//   coin:<achievementId>:<tier>   an achievement coin, tier 0 (Gravel) to 3
//   medal:<badge name>            a season medal or a profile badge
//   grade:<first level>           a season grade badge (1, 26, 51, 76)
//   robot:<robotId>               a robot logged in the Collector's Book
//   stamp:<mapId>                 a map stamp
//   mastery:<classId>:<rank>      a class mastery shield, rank 1 to 5
//   collector:<level>             the Collector level seal
//   spell:<spellId>               a spell token
//   boss:<bossId>                 a Halloween boss defeated
//   service:<years>               a Years of Service club badge (Two-Year Club)
//
// The server checks that the merc owns each key before saving it.

import { SERVICE_BADGE_MAX_YEARS } from "./service-years";

export const SHOWCASE_SLOTS = 6;

export type ShowcaseKind =
	| "boss"
	| "coin"
	| "collector"
	| "grade"
	| "mastery"
	| "medal"
	| "robot"
	| "service"
	| "spell"
	| "stamp";

export type ShowcaseItem =
	| { bossId: string; kind: "boss" }
	| { achievementId: string; kind: "coin"; tier: number }
	| { kind: "collector"; level: number }
	| { kind: "grade"; level: number }
	| { classId: string; kind: "mastery"; rank: number }
	| { badge: string; kind: "medal" }
	| { kind: "robot"; robotId: string }
	| { kind: "service"; years: number }
	| { kind: "spell"; spellId: string }
	| { kind: "stamp"; mapId: string };

const ID = /^[a-z0-9_-]{1,64}$/;
const BADGE = /^[A-Za-z0-9 '.,&-]{1,48}$/;

function whole(text: string | undefined, min: number, max: number) {
	if (text === undefined || !/^\d{1,3}$/.test(text)) {
		return null;
	}
	const value = Number(text);
	return value >= min && value <= max ? value : null;
}

/** Reads a key; null when it is not a showcase key. */
export function parseShowcaseKey(key: string): ShowcaseItem | null {
	const [kind, first, second] = key.split(":");
	switch (kind) {
		case "boss":
			return first && ID.test(first) ? { bossId: first, kind } : null;
		case "coin": {
			const tier = whole(second, 0, 3);
			return first && ID.test(first) && tier !== null
				? { achievementId: first, kind, tier }
				: null;
		}
		case "collector": {
			const level = whole(first, 1, 50);
			return level === null ? null : { kind, level };
		}
		case "grade": {
			const level = whole(first, 1, 100);
			return level === null ? null : { kind, level };
		}
		case "mastery": {
			const rank = whole(second, 1, 5);
			return first && ID.test(first) && rank !== null
				? { classId: first, kind, rank }
				: null;
		}
		case "medal": {
			const badge = key.slice("medal:".length);
			return BADGE.test(badge) ? { badge, kind } : null;
		}
		case "robot":
			return first && ID.test(first) ? { kind, robotId: first } : null;
		case "service": {
			const years = whole(first, 1, SERVICE_BADGE_MAX_YEARS);
			return years === null ? null : { kind, years };
		}
		case "spell":
			return first && ID.test(first) ? { kind, spellId: first } : null;
		case "stamp":
			return first && ID.test(first) ? { kind, mapId: first } : null;
		default:
			return null;
	}
}

/** The key of an item: the inverse of parseShowcaseKey. */
export function showcaseKey(item: ShowcaseItem): string {
	switch (item.kind) {
		case "boss":
			return `boss:${item.bossId}`;
		case "coin":
			return `coin:${item.achievementId}:${item.tier}`;
		case "collector":
			return `collector:${item.level}`;
		case "grade":
			return `grade:${item.level}`;
		case "mastery":
			return `mastery:${item.classId}:${item.rank}`;
		case "medal":
			return `medal:${item.badge}`;
		case "robot":
			return `robot:${item.robotId}`;
		case "service":
			return `service:${item.years}`;
		case "spell":
			return `spell:${item.spellId}`;
		case "stamp":
			return `stamp:${item.mapId}`;
		default:
			return "";
	}
}

/** A clean list of slots: valid keys, no repeats, at most six. */
export function cleanShowcase(keys: readonly unknown[]): string[] {
	const out: string[] = [];
	for (const key of keys) {
		if (
			typeof key === "string" &&
			!out.includes(key) &&
			parseShowcaseKey(key) &&
			out.length < SHOWCASE_SLOTS
		) {
			out.push(key);
		}
	}
	return out;
}
