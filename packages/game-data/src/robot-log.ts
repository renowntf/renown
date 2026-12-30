// The robot log: which robots a merc has met and destroyed. The game server
// reads each robot's identity off the robot itself (the name its population
// file gave it, its class, its wave-bar icon), counts sightings and kills per
// merc, and reports them to the API. The Collector's Book shows the log, and
// contracts can name one robot.
//
// The rules here are shared by the plugin (renown/robots.inc), the API and
// the site. The roster of every robot a mission can send is a separate file,
// built from the population files.

import {
	HALLOWEEN_BOSS_CLASS,
	type HalloweenBossLogEntry,
	type HalloweenBossLogTotals,
	halloweenBossReportProblem,
	isHalloweenBossNamespace,
} from "./halloween-bosses";
import { ROBOT_DESTROYED_EVENT } from "./robot-events";

/** A robot's class, lower case. A Tank is not a player class. */
export const ROBOT_CLASSES = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
	"tank",
] as const;

export type RobotClass = (typeof ROBOT_CLASSES)[number];

const ROBOT_CLASS_SET: ReadonlySet<string> = new Set(ROBOT_CLASSES);

export function isRobotClass(value: unknown): value is RobotClass {
	return typeof value === "string" && ROBOT_CLASS_SET.has(value);
}

/** The label of a class, as TF2 writes it. */
export const ROBOT_CLASS_LABELS: Readonly<Record<RobotClass, string>> = {
	demoman: "Demoman",
	engineer: "Engineer",
	heavy: "Heavy",
	medic: "Medic",
	pyro: "Pyro",
	scout: "Scout",
	sniper: "Sniper",
	soldier: "Soldier",
	spy: "Spy",
	tank: "Tank",
};

/** The longest robot id. Keep in step with RENOWN_ROBOT_ID_LENGTH. */
export const ROBOT_ID_MAX_LENGTH = 47;
/** The longest robot name and icon the game server reports. */
export const ROBOT_NAME_MAX_LENGTH = 63;
export const ROBOT_ICON_MAX_LENGTH = 47;

/** A robot id: lower-case words joined by single dashes. */
export const ROBOT_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** A wave-bar icon name, such as "heavy_deflector". Empty when not set. */
export const ROBOT_ICON_PATTERN = /^[a-z0-9_]*$/;

/** The id of the Tank, which has no name of its own. */
export const ROBOT_TANK_ID = "tank";

/**
 * The name TF2 gives a robot whose population file sets no "Name". Such a
 * robot is logged under its class.
 */
export const ROBOT_UNNAMED = "tfbot";

/**
 * TF2's own word for the Heavy's class. A Heavy whose population file sets no
 * "Name" can carry it as its name. Game servers before 31 Dec 2026 logged
 * such a robot, and banked its heads, under this word: stored ids are read
 * through currentRobotId.
 */
export const ROBOT_HEAVY_WORD = "heavyweapons";

/** The robot id a stored or reported id stands for now: the old id of the
 * plain Heavy is "heavy", every other id is itself. */
export function currentRobotId(id: string): string {
	return id === ROBOT_HEAVY_WORD ? "heavy" : id;
}

/**
 * TF2 keeps 31 bytes of a player's name, and a robot is a player. A longer
 * "Name" in a population file is cut there in the game, so the id is made
 * from the first 31 bytes only.
 */
export const ROBOT_GAME_NAME_BYTES = 31;

const TRAILING_DASHES = /-+$/;
const nameEncoder = new TextEncoder();

function idCharacter(byte: number): string {
	// A to Z become a to z.
	const lower = byte >= 65 && byte <= 90 ? byte + 32 : byte;
	const letter = lower >= 97 && lower <= 122;
	const digit = lower >= 48 && lower <= 57;
	return letter || digit ? String.fromCharCode(lower) : "";
}

/**
 * The id of a robot, from the name its population file gives it: the first
 * 31 bytes, lower case, every run of bytes other than a-z and 0-9 becomes one
 * dash. "Giant Rapid Fire Soldier" is "giant-rapid-fire-soldier". A robot
 * without a name, or with TF2's word for the Heavy's class as its name, is
 * its class: "scout", "heavy". The plugin applies the same rule,
 * byte by byte, to the robot's in-game name (BuildRenownRobotId).
 */
export function robotIdFromName(
	name: string | null | undefined,
	robotClass: RobotClass
): string {
	const bytes = nameEncoder
		.encode(name ?? "")
		.subarray(0, ROBOT_GAME_NAME_BYTES);
	let id = "";
	let gap = false;
	for (const byte of bytes) {
		const character = idCharacter(byte);
		if (character === "") {
			gap = true;
			continue;
		}
		if (gap && id !== "") {
			id += "-";
		}
		gap = false;
		id += character;
	}
	id = id.slice(0, ROBOT_ID_MAX_LENGTH).replace(TRAILING_DASHES, "");
	return id === "" || id === ROBOT_UNNAMED || id === ROBOT_HEAVY_WORD
		? robotClass
		: id;
}

/** The name shown for a robot whose population file sets none. */
export function robotDisplayName(
	name: string | null | undefined,
	robotClass: RobotClass
): string {
	const trimmed = (name ?? "").trim();
	const word = trimmed.toLowerCase();
	return word === "" || word === ROBOT_UNNAMED || word === ROBOT_HEAVY_WORD
		? ROBOT_CLASS_LABELS[robotClass]
		: trimmed;
}

// Contracts.

/** A merc helped destroy a robot: the kill, an assist, or damage dealt. */
// ROBOT_DESTROYED_EVENT is defined once, in robot-events.ts, and imported here.
/** A robot arrived while the merc was on the defending team. */
export const ROBOT_SEEN_EVENT = "renown_robot_seen";

export const ROBOT_CONTRACT_EVENTS = [
	ROBOT_DESTROYED_EVENT,
	ROBOT_SEEN_EVENT,
] as const;

export type RobotContractEvent = (typeof ROBOT_CONTRACT_EVENTS)[number];

export function isRobotContractEvent(
	value: unknown
): value is RobotContractEvent {
	return value === ROBOT_DESTROYED_EVENT || value === ROBOT_SEEN_EVENT;
}

/**
 * The filter fields the plugin understands on a robot contract, besides
 * "wave". A field outside this list never matches.
 */
export const ROBOT_CONTRACT_FILTER_FIELDS = [
	"robot",
	"robot_class",
	"robot_icon",
	"giant",
	"boss",
	"attacker_class",
	"side",
] as const;

export interface RobotContractTarget {
	/**
	 * Only for mercs playing this class: "destroy one as a Medic". It counts
	 * for every credited merc of that class, also one who assisted.
	 */
	attackerClass?: Exclude<RobotClass, "tank">;
	/** Only robots with a boss health bar ("1") or without one ("0"). */
	boss?: boolean;
	/** Only giants ("1") or only normal-size robots ("0"). */
	giant?: boolean;
	/** One wave-bar icon, such as "heavy_deflector". */
	icon?: string;
	/** One robot, by id. */
	robot?: string;
	/** One class of robot. */
	robotClass?: RobotClass;
}

/**
 * The contract filters that select the given robots. A contract holds at
 * most four filters, and this never returns more than five keys, so leave one
 * out when a "wave" filter is added too.
 */
export function robotContractFilters(
	target: RobotContractTarget
): Record<string, string> {
	const filters: Record<string, string> = {};
	if (target.robot) {
		filters.robot = target.robot;
	}
	if (target.robotClass) {
		filters.robot_class = target.robotClass;
	}
	if (target.icon) {
		filters.robot_icon = target.icon;
	}
	if (target.giant !== undefined) {
		filters.giant = target.giant ? "1" : "0";
	}
	if (target.boss !== undefined) {
		filters.boss = target.boss ? "1" : "0";
	}
	if (target.attackerClass) {
		filters.attacker_class = target.attackerClass;
	}
	return filters;
}

const YES_OR_NO = /^[01]$/;

/**
 * Says what is wrong with the filters of a robot contract, or nothing when
 * the plugin can match them.
 */
export function robotContractProblem(
	event: string,
	filters: Readonly<Record<string, string>>
): string | undefined {
	if (!isRobotContractEvent(event)) {
		return "Not a robot contract event";
	}
	const allowed: ReadonlySet<string> = new Set([
		...ROBOT_CONTRACT_FILTER_FIELDS,
		"wave",
	]);
	for (const [field, value] of Object.entries(filters)) {
		if (!allowed.has(field)) {
			return `Unknown robot filter "${field}"`;
		}
		if (
			field === "robot" &&
			!(ROBOT_ID_PATTERN.test(value) && value.length <= ROBOT_ID_MAX_LENGTH)
		) {
			return "The robot filter is not a robot id";
		}
		if (field === "robot_class" && !isRobotClass(value)) {
			return "The robot_class filter is not a class";
		}
		if (
			field === "attacker_class" &&
			!(isRobotClass(value) && value !== "tank")
		) {
			return "The attacker_class filter is not a merc class";
		}
		if ((field === "giant" || field === "boss") && !YES_OR_NO.test(value)) {
			return `The ${field} filter is "1" or "0"`;
		}
	}
	if (Object.keys(filters).length > 4) {
		return "A contract holds at most four filters";
	}
}

// The report of a game server.

/** The most robots one report carries. Keep in step with RENOWN_ROBOT_BATCH. */
export const ROBOT_REPORT_MAX_ROBOTS = 48;
/** The most sightings or kills of one robot in one report. */
export const ROBOT_REPORT_MAX_COUNT = 5000;

/**
 * The class of a report entry: a robot's class, or "halloween" for a
 * Halloween boss (halloween-bosses.ts), which goes out in the same report.
 */
export type RobotReportClass = RobotClass | typeof HALLOWEEN_BOSS_CLASS;

export function isRobotReportClass(value: unknown): value is RobotReportClass {
	return value === HALLOWEEN_BOSS_CLASS || isRobotClass(value);
}

/** One robot in a report: who it is, and what the merc added since the last. */
export interface RobotReportEntry {
	boss: boolean;
	class: RobotReportClass;
	/** Robots of this kind the merc helped destroy since the last report. */
	destroyed: number;
	giant: boolean;
	icon: string;
	id: string;
	name: string;
	/** Robots of this kind that arrived since the last report. */
	seen: number;
}

export interface RobotReport {
	/**
	 * A name for this report that the game server never reuses for the same
	 * merc. A report sent twice is counted once.
	 */
	batch: string;
	map: string;
	missionId: string;
	robots: readonly RobotReportEntry[];
	serverId: string;
	steamId: string;
	syncedAt: string;
}

/** The API's answer to a report. */
export interface RobotReportAnswer {
	accepted: true;
	/** Names of the robots this report put in the merc's log for the first time. */
	discovered: readonly string[];
	/** True when this report was already counted. */
	duplicate: boolean;
}

/**
 * Says what is wrong with a report entry that has the right shape, or
 * nothing. The id must be the one the name gives, so a report cannot file a
 * robot under another robot's id. A Halloween boss has its own rules, and
 * its ids are closed to robots. The plain Heavy's old id passes too: a game
 * server sends it until its plugin is updated.
 */
export function robotReportEntryProblem(
	entry: RobotReportEntry
): string | undefined {
	if (entry.class === HALLOWEEN_BOSS_CLASS) {
		return halloweenBossReportProblem(entry);
	}
	if (isHalloweenBossNamespace(entry.id)) {
		return "Only a Halloween boss has a Halloween boss id";
	}
	if (entry.class === "tank") {
		if (entry.id !== ROBOT_TANK_ID) {
			return "A Tank is logged as the tank";
		}
	} else if (
		currentRobotId(entry.id) !== robotIdFromName(entry.name, entry.class)
	) {
		return "Robot id does not match its name";
	}
	if (entry.seen === 0 && entry.destroyed === 0) {
		return "Robot entry reports nothing";
	}
}

// What the site reads.

/** One robot in a merc's log. */
export interface RobotLogEntry {
	boss: boolean;
	class: RobotClass;
	destroyed: number;
	/** When the merc first helped destroy one, or null when never. */
	firstDestroyedAt: string | null;
	/** The mission the merc first met it on. */
	firstMission: string;
	firstSeenAt: string;
	giant: boolean;
	icon: string;
	id: string;
	lastSeenAt: string;
	/** Every mission the merc has met it on, oldest first. */
	missions: readonly string[];
	name: string;
	seen: number;
}

export interface RobotLogTotals {
	/** Robots helped destroyed, all kinds together. */
	destroyed: number;
	/** Kinds of robot destroyed at least once. */
	kindsDestroyed: number;
	/** Kinds of robot met. */
	kindsSeen: number;
	seen: number;
}

/** A merc's robot log: `GET /api/renown/robots`. */
export interface RobotLog {
	/** The Halloween bosses met, apart from the robots. */
	bosses: readonly HalloweenBossLogEntry[];
	bossTotals: HalloweenBossLogTotals;
	robots: readonly RobotLogEntry[];
	/** Null for a signed-in account with no linked Steam ID. */
	steamId: string | null;
	totals: RobotLogTotals;
}

/** One robot the game has shown to any merc. */
export interface RobotCatalogEntry {
	boss: boolean;
	class: RobotClass;
	giant: boolean;
	icon: string;
	id: string;
	missions: readonly string[];
	name: string;
}

/** Every robot any merc has met: `GET /api/renown/robots/catalog`. */
export interface RobotCatalog {
	robots: readonly RobotCatalogEntry[];
}

export function robotLogTotals(
	robots: readonly Pick<RobotLogEntry, "destroyed" | "seen">[]
): RobotLogTotals {
	let seen = 0;
	let destroyed = 0;
	let kindsDestroyed = 0;
	for (const robot of robots) {
		seen += robot.seen;
		destroyed += robot.destroyed;
		if (robot.destroyed > 0) {
			kindsDestroyed += 1;
		}
	}
	return { destroyed, kindsDestroyed, kindsSeen: robots.length, seen };
}
