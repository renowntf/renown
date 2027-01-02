// The whole map from the plan: the ground, the places, and what a wave of Mann
// vs. Machine needs. Nothing about the layout is decided here: places.ts,
// routes.ts and hills.ts say what is where, and looks.ts which places have left
// their grey blocks behind.
//
// The river is a dry bed: water comes later.

import {
	type Box,
	box,
	type Point,
	SKYBOX,
	type Solid,
	TRIGGER,
} from "../solids";
import type { Entity, OwnMap } from "../vmf";
import {
	bars,
	blocksOf,
	decks,
	inSteps,
	isFree,
	pipes,
	rails,
	standAt,
	tunnels,
} from "./blocks";
import { columns, Ground, shell } from "./ground";
import { hills } from "./hills";
import { entitiesOf, lookOf } from "./looks";
import { cores, rocks } from "./mesas";
import { MAP_NAME, NAMED, spawnOf } from "./mission";
import { PLACES } from "./places";
import {
	BOMB_PATH,
	CAMPS,
	HATCH,
	MEASURES,
	type Spot,
	STARTS,
	TANK_START,
} from "./routes";

const RED = 2;
const BLU = 3;
/** Eyes of a standing player over the feet. */
export const EYES = 72;

const text = (values: readonly number[]): string =>
	values.map((value) => Math.round(value)).join(" ");

const from = (a: Point, b: Point): number =>
	Math.hypot(a[0] - b[0], a[1] - b[1]);

const facing = (at: Point, to: Point): number =>
	Math.round((Math.atan2(to[1] - at[1], to[0] - at[0]) * 180) / Math.PI);

const nearestPlace = (at: Point): Point =>
	PLACES.reduce((best, one) => (from(at, one.at) < from(at, best.at) ? one : best))
		.at;

/** Room for a giant beside the next one. */
const GAP = 112;

/** Nobody appears half in a slope: the ground is level all around the feet. */
function isLevel(ground: Ground, [x, y]: Point): boolean {
	const around = [-48, 0, 48].flatMap((east) =>
		[-48, 0, 48].map((north) => ground.at(x + east, y + north))
	);
	return Math.max(...around) - Math.min(...around) < 16;
}

/**
 * Free spots to appear at: the nearest ones to `at`, on the side `to` is on,
 * on level ground and clear of every block. A start can lie against a
 * building.
 */
function spotsNear(
	ground: Ground,
	at: Point,
	to: Point,
	count: number
): Point[] {
	const grid: Point[] = [];
	for (let x = -6; x <= 6; x++) {
		for (let y = -6; y <= 6; y++) {
			grid.push([at[0] + x * GAP, at[1] + y * GAP]);
		}
	}
	const ahead = ([x, y]: Point): number =>
		(x - at[0]) * (to[0] - at[0]) + (y - at[1]) * (to[1] - at[1]);
	const found = grid
		.filter((spot) => ahead(spot) >= 0 && isFree(spot, 72) && isLevel(ground, spot))
		.sort((a, b) => from(a, at) - from(b, at))
		.slice(0, count);
	if (found.length < count) {
		throw new Error(`no room for ${count} to appear at ${text(at)}`);
	}
	return found;
}

/** A box around spots, from under the ground to over the head. */
function around(ground: Ground, spots: readonly Point[], more: number): Box {
	const [xs, ys] = [spots.map(([x]) => x), spots.map(([, y]) => y)];
	const z = spots.map(([x, y]) => ground.at(x, y));
	return [
		Math.min(...xs) - more,
		Math.min(...ys) - more,
		Math.min(...z) - 16,
		Math.max(...xs) + more,
		Math.max(...ys) + more,
		Math.max(...z) + 192,
	];
}

const trigger = (size: Box): Solid[] => [box(size, { side: TRIGGER })];

interface Team {
	count: number;
	/** Only the base of the test wave is open. */
	isOpen: boolean;
	name: string;
	team: number;
	to: Point;
}

/** A room to appear in: the spots, and the trigger around them. */
function spawnRoom(ground: Ground, at: Point, room: Team): Entity[] {
	const spots = spotsNear(ground, at, room.to, room.count);
	const common = {
		StartDisabled: room.isOpen ? 0 : 1,
		TeamNum: room.team,
	};
	return [
		...spots.map(([x, y]) => ({
			keys: {
				...common,
				angles: `0 ${facing(at, room.to)} 0`,
				classname: "info_player_teamspawn",
				origin: text([x, y, ground.at(x, y) + 8]),
				targetname: room.name,
			},
		})),
		{
			keys: {
				...common,
				classname: "func_respawnroom",
				targetname: `${room.name}_room`,
			},
			solids: trigger(around(ground, spots, 64)),
		},
	];
}

const campRoom = (ground: Ground, { at, gate, label }: Spot): Entity[] =>
	spawnRoom(ground, at, {
		count: 6,
		isOpen: true,
		name: spawnOf(label),
		team: BLU,
		to: gate ?? nearestPlace(at),
	});

const startRoom = (ground: Ground, { at, label }: Spot, row: number): Entity[] =>
	spawnRoom(ground, at, {
		count: row === 0 ? 12 : 4,
		isOpen: row === 0,
		name: `red_${label.toLowerCase()}`,
		team: RED,
		to: nearestPlace(at),
	});

/** Beside the open start, so nobody appears in it. */
function upgrades(ground: Ground): Entity {
	const at = (STARTS[0] as Spot).at;
	const room = around(ground, spotsNear(ground, at, nearestPlace(at), 12), 64);
	return {
		keys: { classname: "func_upgradestation" },
		solids: trigger([room[3] + 16, room[1], room[2], room[3] + 144, room[4], room[5]]),
	};
}

/** The bomb, in front of the first camp on the way to its gate. */
function bomb(ground: Ground): Entity {
	const { at, gate = HATCH } = CAMPS[0] as Spot;
	const part = 480 / from(at, gate);
	const [x, y] = [
		at[0] + (gate[0] - at[0]) * part,
		at[1] + (gate[1] - at[1]) * part,
	];
	return {
		keys: {
			classname: "item_teamflag",
			flag_icon: "../hud/objectives_flagpanel_carried",
			flag_model: "models/props_td/atom_bomb.mdl",
			flag_paper: "player_intel_papertrail",
			flag_trail: "flagtrail",
			GameType: 1,
			NeutralType: 1,
			origin: text([x, y, ground.at(x, y) + 16]),
			ReturnBetweenWaves: 1,
			ReturnTime: 60_000,
			ScoringType: 0,
			StartDisabled: 0,
			targetname: NAMED.bomb,
			TeamNum: BLU,
			trail_effect: 1,
		},
	};
}

function hatch(ground: Ground): Entity[] {
	const [x, y] = HATCH;
	const z = ground.at(x, y);
	const win = `${NAMED.win},RoundWin,,0,-1`;
	return [
		{
			keys: { classname: "func_detail" },
			solids: [
				box([x - 128, y - 128, z - 16, x + 128, y + 128, z + 4], {
					lightmap: 32,
					side: "dev/reflectivity_30",
				}),
			],
		},
		{
			keys: {
				capturepoint: 1,
				classname: "func_capturezone",
				StartDisabled: 0,
				targetname: "capturezone_blue",
				TeamNum: BLU,
			},
			outputs: [["OnCapture", win]],
			solids: trigger([x - 96, y - 96, z, x + 96, y + 96, z + 160]),
		},
		{
			keys: {
				classname: "game_round_win",
				force_map_reset: 1,
				origin: text([x, y, z + 64]),
				switch_teams: 0,
				targetname: NAMED.win,
				TeamNum: BLU,
			},
		},
		...[
			{ name: NAMED.tankDeploys, outputs: [["OnTrigger", win]] as const },
			{ name: NAMED.tankDead, outputs: undefined },
		].map(({ name, outputs }) => ({
			keys: {
				classname: "logic_relay",
				origin: text([x, y, z + 96]),
				spawnflags: 0,
				StartDisabled: 0,
				targetname: name,
			},
			outputs,
		})),
	];
}

/** The bomb path from where the tank joins it. */
export function tankLine(): Point[] {
	const near = BOMB_PATH.map((at) => from(at, TANK_START));
	return BOMB_PATH.slice(near.lastIndexOf(Math.min(...near)));
}

function tankPath(ground: Ground): Entity[] {
	const line = inSteps(tankLine(), 400);
	return line.map(([x, y], row) => {
		const keys: Record<string, number | string> = {
			classname: "path_track",
			orientationtype: 1,
			origin: text([x, y, ground.at(x, y) + 8]),
			radius: 0,
			spawnflags: 0,
			speed: 0,
			targetname: `${NAMED.tankPath}${row + 1}`,
		};
		if (row + 1 < line.length) {
			keys.target = `${NAMED.tankPath}${row + 2}`;
		}
		return { keys };
	});
}

/** Robots like these parts of the mesh better, so they keep to the bomb path. */
const preferred = (ground: Ground): Entity[] =>
	bars(
		inSteps(BOMB_PATH, 800),
		[-200, 200],
		([x, y]) => {
			const z = ground.at(x, y);
			return [z - 96, z + 160];
		},
		{ side: TRIGGER }
	).map((solid) => ({
		keys: {
			classname: "func_nav_prefer",
			start_disabled: 0,
			team: BLU,
			targetname: "bomb_path",
		},
		solids: [solid],
	}));

/** Cameras on the spots where the frame rate will be read. */
const cameras = (ground: Ground): Entity[] =>
	MEASURES.map(({ at, label }, row) => ({
		keys: {
			angles: `10 ${facing(at, nearestPlace(at))} 0`,
			classname: "info_observer_point",
			defaultwelcome: row === 0 ? 1 : 0,
			fov: 0,
			origin: text([at[0], at[1], standAt(ground, at) + EYES]),
			targetname: `measure_${label.toLowerCase()}`,
		},
	}));

/** One of each, in the sky over the middle. */
function rules(): Entity[] {
	const origin = (row: number) => `${row * 64} 0 1400`;
	const list: Entity["keys"][] = [
		{
			_ambient: "168 174 176 250",
			_ambientHDR: "168 174 176 350",
			_AmbientScaleHDR: 1,
			_light: "240 214 193 700",
			_lightHDR: "240 214 193 850",
			_lightscaleHDR: 1,
			// The low sun of Valve's Badlands, whose sky this map has.
			angles: "-30 210 0",
			classname: "light_environment",
			pitch: -30,
			SunSpreadAngle: 5,
		},
		{
			angles: "90 320 0",
			classname: "shadow_control",
			color: "111 111 111",
			disableallshadows: 0,
			distance: 75,
		},
		{ classname: "tf_logic_mann_vs_machine" },
		{ classname: "tf_gamerules", ctf_overtime: 1, targetname: "gamerules" },
		{ classname: "env_tonemap_controller", targetname: "tonemap_global" },
		{
			classname: "env_fog_controller",
			farz: -1,
			fogcolor: "178 168 150",
			fogenable: 1,
			fogend: 14_000,
			fogmaxdensity: 0.6,
			fogstart: 2500,
			spawnflags: 1,
		},
	];
	return [
		...list.map((keys, row) => ({ keys: { ...keys, origin: origin(row) } })),
		{
			keys: { classname: "logic_auto", origin: origin(list.length), spawnflags: 1 },
			outputs: [
				["OnMapSpawn", "tonemap_global,SetAutoExposureMin,0.5,0,-1"],
				["OnMapSpawn", "tonemap_global,SetAutoExposureMax,1.5,0,-1"],
				["OnMapSpawn", "tonemap_global,SetBloomScale,0.1,0,-1"],
			],
		},
	];
}

export function makeMap(): OwnMap {
	const ground = new Ground(hills());
	const places = PLACES.map((place) => ({ look: lookOf(place), place }));
	return {
		entities: [
			...rules(),
			{
				keys: { classname: "func_detail" },
				solids: [
					...places.flatMap(
						({ look, place }) => look?.solids ?? blocksOf(ground, place)
					),
					...decks(),
					...rails(ground),
					...pipes(ground),
					...tunnels(),
					...rocks(),
				],
			},
			...places.flatMap(({ look }) => (look ? entitiesOf(look) : [])),
			...STARTS.flatMap((start, row) => startRoom(ground, start, row)),
			upgrades(ground),
			...CAMPS.flatMap((camp) => campRoom(ground, camp)),
			bomb(ground),
			...hatch(ground),
			...tankPath(ground),
			...preferred(ground),
			...cameras(ground),
		],
		name: MAP_NAME,
		world: {
			keys: {
				classname: "worldspawn",
				maxpropscreenwidth: -1,
				skyname: "sky_badlands_01",
			},
			solids: [
				...shell(),
				...ground.tiles(),
				...columns(ground).map((size) => box(size, { side: SKYBOX })),
				...cores(),
			],
		},
	};
}
