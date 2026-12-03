// The Halloween bosses: the four TF2 bosses that crash a wave as a side
// objective (plugin renown/bosses.inc), and their pages in the Collector's
// Book, in the Enemies chapter next to the robots.
//
// A boss is logged like a robot. The game server reports it in the robot
// report (`POST /api/renown/server-robots`) with the class "halloween", the
// API keeps it in the robot log, and the merc's log (`GET /api/renown/robots`)
// lists it under `bosses`, apart from the robots.
//
// - Met: the boss crashed a wave while the merc was on the defending team.
// - Defeated: the boss went down and the merc was credited (hit it, or was a
//   Medic healing somebody who did).
//
// This file imports nothing, so the server and the site use the same copy.

/** The class a boss is reported under in the robot report. */
export const HALLOWEEN_BOSS_CLASS = "halloween";

/**
 * Every boss id starts with this, and no robot id may: a robot from a
 * population file named after a boss cannot land on a boss page.
 */
export const HALLOWEEN_BOSS_ID_PREFIX = "halloween-";

/** The ids the plugin uses: sm_renown_boss and the "halloween_boss" filter. */
export const HALLOWEEN_BOSS_GAME_IDS = [
	"horsemann",
	"monoculus",
	"merasmus",
	"skeleton_king",
] as const;

export type HalloweenBossGameId = (typeof HALLOWEEN_BOSS_GAME_IDS)[number];

export interface HalloweenBoss {
	/** The Book page text. */
	about: string;
	/** Health with no merc counted. Keep in step with bosses.inc. */
	baseHealth: number;
	/** Where TF2 first sent it. */
	debut: { event: string; map: string; mapFile: string; year: number };
	/** TF2's own entity, so it looks, sounds and fights as on its map. */
	entity: string;
	/** How it fights, one short line each. */
	fights: readonly string[];
	gameId: HalloweenBossGameId;
	/** Health added for every merc on RED. Keep in step with bosses.inc. */
	healthPerMerc: number;
	/** The Book id, and the id in the robot report. */
	id: string;
	/** The model in the game files, for the Book's render. */
	model: string;
	/** The name in the log and in "New in your Collector's Book". */
	name: string;
	/** Who it goes after. The first two swing at robots too, as in TF2. */
	targets: "everyone" | "mercs";
	/** The name on the HUD. */
	title: string;
}

export const HALLOWEEN_BOSSES: readonly HalloweenBoss[] = [
	{
		about:
			"Mann Manor's oldest tenant. No head, no horse, one very large axe. He swings at whatever is nearest and does not check which team it is on.",
		baseHealth: 3000,
		debut: {
			event: "Scream Fortress",
			map: "Mann Manor",
			mapFile: "cp_manor_event",
			year: 2010,
		},
		entity: "headless_hatman",
		fights: [
			"Chases one victim at a time and cuts them down with the Headtaker.",
			"Shouts Boo! to scare everybody close by.",
			"Robots in his way get the axe too.",
		],
		gameId: "horsemann",
		healthPerMerc: 1200,
		id: "halloween-horsemann",
		model: "models/bots/headless_hatman.mdl",
		name: "Horseless Headless Horsemann",
		targets: "everyone",
		title: "THE HORSELESS HEADLESS HORSEMANN",
	},
	{
		about:
			"The Demoman's missing eye, back from the dead and several sizes bigger. It floats, it teleports, and it fires smaller eyes that explode.",
		baseHealth: 4000,
		debut: {
			event: "Very Scary Halloween Special",
			map: "Eyeaduct",
			mapFile: "koth_viaduct_event",
			year: 2011,
		},
		entity: "eyeball_boss",
		fights: [
			"Fires explosive eyeballs from the air.",
			"Teleports across the map when it gets bored.",
			"Fights for the robots: it only goes after mercs.",
			"Leaves by itself when its time is up.",
		],
		gameId: "monoculus",
		healthPerMerc: 1400,
		id: "halloween-monoculus",
		model: "models/props_halloween/halloween_demoeye.mdl",
		name: "MONOCULUS!",
		targets: "mercs",
		title: "MONOCULUS!",
	},
	{
		about:
			"A wizard, a bad roommate, and the keeper of the Bombinomicon. Staff up close, bombs at range, and when he is losing he hides as a piece of furniture.",
		baseHealth: 6000,
		debut: {
			event: "Spectral Halloween Special",
			map: "Ghost Fort",
			mapFile: "koth_lakeside_event",
			year: 2012,
		},
		entity: "merasmus",
		fights: [
			"Hits with his staff up close and throws bombs at range.",
			"Casts spells on everybody around him.",
			"Hides as a prop to get his breath back.",
			"Robots in his way get hit too.",
		],
		gameId: "merasmus",
		healthPerMerc: 1800,
		id: "halloween-merasmus",
		model: "models/bots/merasmus/merasmus.mdl",
		name: "Merasmus",
		targets: "everyone",
		title: "MERASMUS",
	},
	{
		about:
			"Helltower's crowned skeleton. Slow, huge, and in no hurry. He walks up to a merc, and the merc stops being a problem.",
		baseHealth: 2500,
		debut: {
			event: "Scream Fortress 2013",
			map: "Helltower",
			mapFile: "plr_hightower_event",
			year: 2013,
		},
		entity: "tf_zombie",
		fights: [
			"Walks the mercs down and swings with both arms.",
			"Fights for the robots: he only goes after mercs.",
		],
		gameId: "skeleton_king",
		healthPerMerc: 800,
		id: "halloween-skeleton-king",
		model: "models/bots/skeleton_sniper_boss/skeleton_sniper_boss.mdl",
		name: "Skeleton King",
		targets: "mercs",
		title: "THE SKELETON KING",
	},
];

const BY_ID: ReadonlyMap<string, HalloweenBoss> = new Map(
	HALLOWEEN_BOSSES.map((boss) => [boss.id, boss])
);
const BY_GAME_ID: ReadonlyMap<string, HalloweenBoss> = new Map(
	HALLOWEEN_BOSSES.map((boss) => [boss.gameId, boss])
);

/** The boss with this Book id. */
export function halloweenBoss(id: string): HalloweenBoss | undefined {
	return BY_ID.get(id);
}

/** The boss the plugin calls by this id, such as "skeleton_king". */
export function halloweenBossByGameId(
	gameId: string
): HalloweenBoss | undefined {
	return BY_GAME_ID.get(gameId);
}

export function isHalloweenBossId(id: unknown): boolean {
	return typeof id === "string" && BY_ID.has(id);
}

/** True for an id only a boss may have, also one no boss has. */
export function isHalloweenBossNamespace(id: string): boolean {
	return id.startsWith(HALLOWEEN_BOSS_ID_PREFIX);
}

/** The health a boss arrives with, for the mercs on RED (at least one). */
export function halloweenBossHealth(
	boss: Pick<HalloweenBoss, "baseHealth" | "healthPerMerc">,
	mercs: number
): number {
	const count = Number.isFinite(mercs) ? Math.max(1, Math.floor(mercs)) : 1;
	return boss.baseHealth + boss.healthPerMerc * count;
}

// The robot report.

/** The fields of a report entry the boss rules read. */
export interface HalloweenBossReportFields {
	boss: boolean;
	class: string;
	destroyed: number;
	giant: boolean;
	icon: string;
	id: string;
	name: string;
	seen: number;
}

/**
 * Says what is wrong with a report entry of the class "halloween", or
 * nothing. A boss is reported under its own id and name, so a game server
 * cannot put a made-up boss in a merc's Book.
 */
export function halloweenBossReportProblem(
	entry: HalloweenBossReportFields
): string | undefined {
	const boss = BY_ID.get(entry.id);
	if (!boss) {
		return "Not a Halloween boss";
	}
	if (entry.name !== boss.name) {
		return "Halloween boss name does not match its id";
	}
	if (entry.giant || !entry.boss || entry.icon !== "") {
		return "A Halloween boss is a boss with no icon";
	}
	if (entry.seen === 0 && entry.destroyed === 0) {
		return "Robot entry reports nothing";
	}
}

// The Book.

/** One boss in a merc's log. */
export interface HalloweenBossLogEntry {
	/** Times the merc was credited when it went down. */
	defeated: number;
	/** When the merc first helped defeat it, or null when never. */
	firstDefeatedAt: string | null;
	/** The mission it first crashed for the merc. */
	firstMission: string;
	firstSeenAt: string;
	id: string;
	lastSeenAt: string;
	/** Every mission it has crashed for the merc, oldest first. */
	missions: readonly string[];
	name: string;
	/** Times it crashed a wave the merc was defending. */
	seen: number;
}

export interface HalloweenBossLogTotals {
	defeated: number;
	/** Bosses defeated at least once, of HALLOWEEN_BOSSES.length. */
	kindsDefeated: number;
	/** Bosses met. */
	kindsSeen: number;
	seen: number;
}

export function halloweenBossLogTotals(
	bosses: readonly Pick<HalloweenBossLogEntry, "defeated" | "seen">[]
): HalloweenBossLogTotals {
	let seen = 0;
	let defeated = 0;
	let kindsDefeated = 0;
	for (const boss of bosses) {
		seen += boss.seen;
		defeated += boss.defeated;
		if (boss.defeated > 0) {
			kindsDefeated += 1;
		}
	}
	return { defeated, kindsDefeated, kindsSeen: bosses.length, seen };
}

/**
 * Collector points for a boss page: some for meeting it, more for the first
 * time it goes down. A boss is rarer than any robot, so a defeated one is
 * worth more than a boss robot (30).
 */
export const HALLOWEEN_BOSS_POINTS = { defeated: 25, met: 15 } as const;

/** The Collector points of the boss pages a merc's log holds. */
export function halloweenBossPoints(
	logged: Iterable<{ defeated: number; id: string }>
): number {
	const met = new Set<string>();
	const defeated = new Set<string>();
	for (const entry of logged) {
		if (!BY_ID.has(entry.id)) {
			continue;
		}
		met.add(entry.id);
		if (entry.defeated > 0) {
			defeated.add(entry.id);
		}
	}
	return (
		met.size * HALLOWEEN_BOSS_POINTS.met +
		defeated.size * HALLOWEEN_BOSS_POINTS.defeated
	);
}

// Contracts.

/** A merc was credited when a Halloween boss went down. */
export const HALLOWEEN_BOSS_DEFEATED_EVENT = "renown_boss_defeated";
/** The contract filter that names one boss, by its game id. */
export const HALLOWEEN_BOSS_FILTER = "halloween_boss";

/** The contract filters for "defeat this boss", or any boss with no id. */
export function halloweenBossContractFilters(
	gameId?: HalloweenBossGameId
): Record<string, string> {
	return gameId ? { [HALLOWEEN_BOSS_FILTER]: gameId } : {};
}
