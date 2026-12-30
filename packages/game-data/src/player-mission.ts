// A mission a player makes in the Mission workshop (renown.tf/workshop): a
// map, money, and waves of squads. The site edits this shape, the API stores
// it, and player-mission-popfile.ts writes it as a TF2 popfile.
//
// Nothing here is free text but the title and the description. Every other
// field is a number with bounds or a name out of our own lists, so what a
// browser sends can never put words of its own into a popfile. The API reads
// each save with readPlayerMission, which refuses what does not fit.

import { chatLength, chatOneLine, cleanChatText } from "./chat";
import { GAUNTLET_MAP_ROUTES } from "./gauntlet-map-routes.generated";
import { GAUNTLET_ROBOT_LIMIT } from "./gauntlet-procgen";
import type { GauntletMapRoutes } from "./gauntlet-procgen-types";
import {
	PLAYER_MISSION_TANK,
	type PlayerMissionRobot,
	playerMissionRobot,
} from "./player-mission-robots";
import { stockMvmMapLabel } from "./stock-map-labels";

export const PLAYER_MISSION_SKILLS = [
	"easy",
	"normal",
	"hard",
	"expert",
] as const;
export type PlayerMissionSkill = (typeof PLAYER_MISSION_SKILLS)[number];

/** A group of one robot in a wave. Times are in seconds. */
export interface PlayerMissionSquad {
	/** Starts only when the squad above it is destroyed. */
	afterLast: boolean;
	/** The most of them on the map at once. */
	atOnce: number;
	/** How many walk in together. */
	batch: number;
	count: number;
	/** Between one batch and the next. */
	gap: number;
	/** A robot of player-mission-robots.ts, by its roster id. */
	robot: string;
	/** Null keeps the skill the robot comes with. */
	skill: PlayerMissionSkill | null;
	/** Each Tank's health; null for every other robot. */
	tankHealth: number | null;
	/** Before the first of them comes. */
	wait: number;
	/** An entrance of the map, or a Tank's path; null takes the usual one. */
	where: string | null;
}

export interface PlayerMissionWave {
	/** Credits the wave's robots drop together. */
	currency: number;
	squads: PlayerMissionSquad[];
}

export interface PlayerMission {
	description: string;
	map: string;
	startingCurrency: number;
	title: string;
	waves: PlayerMissionWave[];
}

interface Bounds {
	max: number;
	min: number;
}

export const PLAYER_MISSION_LIMITS = {
	atOnce: { max: GAUNTLET_ROBOT_LIMIT, min: 1 },
	count: { max: 100, min: 1 },
	description: 300,
	gap: { max: 120, min: 0 },
	/** A mission needs a name of at least this many letters to be shared. */
	nameMin: 3,
	/** Missions one account keeps, shared ones included. */
	perAccount: 20,
	squads: 12,
	startingCurrency: { max: 10_000, min: 0 },
	tankHealth: { max: 60_000, min: 1000 },
	tanks: { max: 4, min: 1 },
	title: 48,
	wait: { max: 300, min: 0 },
	waveCurrency: { max: 5000, min: 0 },
	waves: 10,
} as const satisfies Record<string, Bounds | number>;

/** A mission's id: 12 letters and digits, made by the editor. */
export const PLAYER_MISSION_ID = /^[a-z0-9]{12}$/;

/** Gates that open mid-wave decide which entrance is live on Mannhattan, so
 * a mission for it needs more than waves. */
const LEFT_OUT = new Set(["mvm_mannhattan"]);

const ROUTES = new Map(
	GAUNTLET_MAP_ROUTES.filter(
		(routes) => routes.spawns.length > 0 && !LEFT_OUT.has(routes.map)
	).map((routes) => [routes.map, routes])
);

/** The maps a mission can be made for: TF2's own ones whose entrances, Tank
 * paths and wave relays are known. */
export const PLAYER_MISSION_MAPS: readonly { id: string; label: string }[] = [
	...ROUTES.keys(),
].map((id) => ({ id, label: stockMvmMapLabel(id) }));

export function playerMissionRoutes(
	map: string
): GauntletMapRoutes | undefined {
	return ROUTES.get(map);
}

/** The map's own entrance names, as the editor says them. */
const ENTRANCE_LABELS: Readonly<Record<string, string>> = {
	flankers: "Flank",
	spawnbot: "Main",
	spawnbot_giant: "Giant entrance",
	spawnbot_invasion: "Invasion",
	spawnbot_left: "Left",
	spawnbot_lower: "Lower",
	spawnbot_mission_sniper: "Sniper spot",
	spawnbot_right: "Right",
	spawnbot_scattered: "Scattered",
	spawnbot_single_flag: "Main, one bomb",
};

/** Where a robot can come in on a map: entrances, or paths for the Tank. */
export function playerMissionEntrances(
	map: string,
	robot: string
): { id: string; label: string }[] {
	const routes = ROUTES.get(map);
	if (!routes) {
		return [];
	}
	return robot === PLAYER_MISSION_TANK
		? routes.tankPaths.map(({ name }, index) => ({
				id: name,
				label: `Path ${index + 1}`,
			}))
		: routes.spawns.map(({ name }) => ({
				id: name,
				label: ENTRANCE_LABELS[name] ?? name,
			}));
}

/** The entrance a squad uses: its own, else the giants' for a giant, else
 * the one TF2's own missions use most. */
export function squadEntrance(map: string, squad: PlayerMissionSquad): string {
	const entrances = playerMissionEntrances(map, squad.robot);
	const own = entrances.find(({ id }) => id === squad.where);
	const giants = playerMissionRobot(squad.robot)?.giant
		? entrances.find(({ id }) => id.includes("giant"))
		: undefined;
	return (own ?? giants ?? entrances[0])?.id ?? "";
}

/** A new squad of a robot, with sound timing for its size. */
export function newPlayerMissionSquad(robot: string): PlayerMissionSquad {
	const known = playerMissionRobot(robot);
	const base = {
		afterLast: false,
		robot,
		skill: null,
		tankHealth: null,
		wait: 0,
		where: null,
	};
	if (robot === PLAYER_MISSION_TANK) {
		return {
			...base,
			atOnce: 1,
			batch: 1,
			count: 1,
			gap: 30,
			tankHealth: 20_000,
		};
	}
	return known?.giant
		? { ...base, atOnce: 1, batch: 1, count: 1, gap: 15 }
		: { ...base, atOnce: 6, batch: 3, count: 12, gap: 5 };
}

export function newPlayerMission(map = "mvm_decoy"): PlayerMission {
	return {
		description: "",
		map,
		startingCurrency: 400,
		title: "",
		waves: [{ currency: 400, squads: [newPlayerMissionSquad("scout")] }],
	};
}

/** The mission on another map: entrances of the old one go back to usual. */
export function movePlayerMission(
	mission: PlayerMission,
	map: string
): PlayerMission {
	return {
		...mission,
		map,
		waves: mission.waves.map((wave) => ({
			...wave,
			squads: wave.squads.map((squad) => ({
				...squad,
				where: playerMissionEntrances(map, squad.robot).some(
					({ id }) => id === squad.where
				)
					? squad.where
					: null,
			})),
		})),
	};
}

/** One robot of a wave's bar and how many of it come. */
export interface PlayerMissionTile {
	count: number;
	robot: PlayerMissionRobot;
}

/** The wave bar: each robot once, in the order the wave brings them. */
export function playerMissionWaveBar(
	wave: PlayerMissionWave
): PlayerMissionTile[] {
	const tiles = new Map<string, PlayerMissionTile>();
	for (const squad of wave.squads) {
		const robot = playerMissionRobot(squad.robot);
		const tile = tiles.get(squad.robot);
		if (tile) {
			tile.count += squad.count;
		} else if (robot) {
			tiles.set(squad.robot, { count: squad.count, robot });
		}
	}
	return [...tiles.values()];
}

/** Robots and credits of the whole mission. */
export function playerMissionTotals(mission: PlayerMission): {
	currency: number;
	robots: number;
} {
	return {
		currency: mission.waves.reduce(
			(sum, wave) => sum + wave.currency,
			mission.startingCurrency
		),
		robots: mission.waves.reduce(
			(sum, wave) =>
				sum + wave.squads.reduce((count, squad) => count + squad.count, 0),
			0
		),
	};
}

/** What a mission still needs before it can be shared or downloaded. */
export function playerMissionMissing(mission: PlayerMission): string[] {
	const missing: string[] = [];
	// As it is saved: spaces around a name are no letters of it.
	const name = chatOneLine(mission.title, mission.title.length);
	if (chatLength(name) < PLAYER_MISSION_LIMITS.nameMin) {
		missing.push(
			`Give the mission a name of at least ${PLAYER_MISSION_LIMITS.nameMin} letters.`
		);
	}
	if (mission.waves.length === 0) {
		missing.push("Add a wave.");
	}
	for (const [index, wave] of mission.waves.entries()) {
		if (wave.squads.length === 0) {
			missing.push(`Add a squad to wave ${index + 1}.`);
		}
	}
	return missing;
}

type Read<T> = { problem: string } | { value: T };

function record(
	value: unknown,
	keys: readonly string[]
): Record<string, unknown> | null {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return null;
	}
	return Object.keys(value).every((key) => keys.includes(key))
		? (value as Record<string, unknown>)
		: null;
}

function whole(value: unknown, { max, min }: Bounds): value is number {
	return (
		Number.isInteger(value) && Number(value) >= min && Number(value) <= max
	);
}

const SQUAD_KEYS = [
	"afterLast",
	"atOnce",
	"batch",
	"count",
	"gap",
	"robot",
	"skill",
	"tankHealth",
	"wait",
	"where",
] as const;

function readSquad(
	value: unknown,
	map: string,
	at: string
): Read<PlayerMissionSquad> {
	const limits = PLAYER_MISSION_LIMITS;
	const squad = record(value, SQUAD_KEYS);
	const problem = (text: string) => ({ problem: `${at}: ${text}` });
	if (!squad) {
		return problem("not a squad");
	}
	const { afterLast, atOnce, batch, count, gap, robot, skill, wait } = squad;
	const { tankHealth, where } = squad;
	if (typeof robot !== "string" || !playerMissionRobot(robot)) {
		return problem("pick a robot from the list");
	}
	const tank = robot === PLAYER_MISSION_TANK;
	const most: Bounds = tank ? limits.tanks : limits.count;
	if (!whole(count, most)) {
		return problem(`${most.min} to ${most.max} ${tank ? "Tanks" : "robots"}`);
	}
	if (!whole(atOnce, limits.atOnce)) {
		return problem(`at most ${limits.atOnce.max} robots at once`);
	}
	if (!whole(batch, { max: atOnce, min: 1 })) {
		return problem("no more can walk in together than may be on the map");
	}
	if (!whole(wait, limits.wait)) {
		return problem(`wait 0 to ${limits.wait.max} seconds`);
	}
	if (!whole(gap, limits.gap)) {
		return problem(`0 to ${limits.gap.max} seconds between groups`);
	}
	if (typeof afterLast !== "boolean") {
		return problem("say when the squad starts");
	}
	const knownSkill =
		PLAYER_MISSION_SKILLS.find((entry) => entry === skill) ?? null;
	if (skill !== null && !knownSkill) {
		return problem("unknown skill");
	}
	if (tank ? !whole(tankHealth, limits.tankHealth) : tankHealth !== null) {
		return problem(
			tank
				? `a Tank has ${limits.tankHealth.min} to ${limits.tankHealth.max} health`
				: "only a Tank's health can be set"
		);
	}
	const entrance = playerMissionEntrances(map, robot).find(
		({ id }) => id === where
	);
	if (where !== null && !entrance) {
		return problem("the map has no such entrance");
	}
	return {
		value: {
			afterLast,
			atOnce,
			batch,
			count,
			gap,
			robot,
			skill: tank ? null : knownSkill,
			tankHealth: tank ? (tankHealth as number) : null,
			wait,
			where: entrance?.id ?? null,
		},
	};
}

function readWave(
	value: unknown,
	map: string,
	number: number
): Read<PlayerMissionWave> {
	const limits = PLAYER_MISSION_LIMITS;
	const wave = record(value, ["currency", "squads"]);
	if (!(wave && Array.isArray(wave.squads))) {
		return { problem: `Wave ${number}: not a wave` };
	}
	if (!whole(wave.currency, limits.waveCurrency)) {
		return {
			problem: `Wave ${number}: 0 to ${limits.waveCurrency.max} credits`,
		};
	}
	if (wave.squads.length > limits.squads) {
		return { problem: `Wave ${number}: at most ${limits.squads} squads` };
	}
	const squads: PlayerMissionSquad[] = [];
	for (const [index, entry] of wave.squads.entries()) {
		const read = readSquad(entry, map, `Wave ${number}, squad ${index + 1}`);
		if ("problem" in read) {
			return read;
		}
		squads.push(read.value);
	}
	return { value: { currency: wave.currency, squads } };
}

/**
 * A mission as sent, checked field by field: the clean mission, or the first
 * thing wrong with it. A field nobody knows refuses the whole mission. It may
 * still be unfinished (playerMissionMissing). The API also masks blocked words
 * in the two texts.
 */
export function readPlayerMission(value: unknown): Read<PlayerMission> {
	const limits = PLAYER_MISSION_LIMITS;
	const mission = record(value, [
		"description",
		"map",
		"startingCurrency",
		"title",
		"waves",
	]);
	if (!(mission && Array.isArray(mission.waves))) {
		return { problem: "Not a mission" };
	}
	const { description, map, startingCurrency, title } = mission;
	if (typeof map !== "string" || !ROUTES.has(map)) {
		return { problem: "Pick a map from the list" };
	}
	if (typeof title !== "string" || typeof description !== "string") {
		return { problem: "Not a mission" };
	}
	const name = chatOneLine(title, title.length);
	if (chatLength(name) > limits.title) {
		return { problem: `Keep the name to ${limits.title} characters` };
	}
	const about = cleanChatText(description);
	if (chatLength(about) > limits.description) {
		return {
			problem: `Keep the description to ${limits.description} characters`,
		};
	}
	if (!whole(startingCurrency, limits.startingCurrency)) {
		return {
			problem: `0 to ${limits.startingCurrency.max} credits to start with`,
		};
	}
	if (mission.waves.length > limits.waves) {
		return { problem: `At most ${limits.waves} waves` };
	}
	const waves: PlayerMissionWave[] = [];
	for (const [index, entry] of mission.waves.entries()) {
		const read = readWave(entry, map, index + 1);
		if ("problem" in read) {
			return read;
		}
		waves.push(read.value);
	}
	return {
		value: { description: about, map, startingCurrency, title: name, waves },
	};
}
