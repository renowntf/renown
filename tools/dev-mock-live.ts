// The live board in the mock API (see dev-mock-api.ts and the API's
// routes/live.ts). EXAMPLE DATA ONLY: a made-up match on a made-up server,
// so the live board, its radar, its squad pings, its full scoreboard and
// the server ping show without a real game server. The example mercs wear
// TF2's own boss portraits where a player would wear a Steam picture, one
// has none, and a defender bot stands with them, so each kind of radar
// marker shows.
//
//   MOCK_LIVE=1           signed in: answer GET /api/renown/live with the
//                         example match, a mission with its bomb, hatch and
//                         a Tank.
//   MOCK_LIVE=expedition  the same squad on an Expedition: no mission name,
//                         no last wave, and the Teleporter open.
//   MOCK_LIVE=payload     the same squad on a payload map: the cart, its
//                         track and the checkpoints.
//   MOCK_LIVE=pool        the same squad on an Expedition on one of TF2's
//                         own maps.
//   MOCK_LIVE=workshop    the same squad on a Workshop map, mercs and robots
//                         still in their spawn rooms.
//   Otherwise the route is left to the rest of the mock.

import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { MINUTE } from "./dev-mock/time";

const startedAt = Date.now() - 14 * MINUTE;

const BOSSES = "/assets/renown/bosses";
const SQUAD = [
	{
		avatarUrl: `${BOSSES}/merasmus.png`,
		classId: "soldier",
		damage: 48_210,
		health: [200, 200],
		kad: [58, 6, 2],
		name: "Example Soldier",
		ping: 38,
		score: 96,
	},
	{
		avatarUrl: `${BOSSES}/monoculus.png`,
		classId: "medic",
		damage: 6120,
		health: [98, 150],
		kad: [4, 41, 1],
		name: "Example Medic",
		ping: 74,
		score: 88,
	},
	{
		avatarUrl: `${BOSSES}/horsemann.png`,
		classId: "heavy",
		damage: 61_870,
		health: [450, 300],
		kad: [71, 9, 3],
		name: "Example Heavy",
		ping: 142,
		score: 121,
	},
	{
		avatarUrl: `${BOSSES}/skeleton_king.png`,
		classId: "engineer",
		damage: 33_400,
		health: [0, 125],
		kad: [39, 12, 4],
		name: "Example Engineer",
		ping: 211,
		score: 74,
	},
	{
		avatarUrl: null,
		classId: "demoman",
		damage: 29_950,
		health: [41, 175],
		kad: [33, 7, 1],
		name: "Example Demoman",
		ping: 18,
		score: 61,
	},
] as const;

/** Where a merc stands, in HU, and where they look. */
interface Stand {
	x: number;
	y: number;
	yaw: number;
}

/** Each robot: class, giant, wave icon, x, y, health, most health. */
type Robot = readonly [
	classId: string,
	giant: boolean,
	icon: string,
	x: number,
	y: number,
	health: number,
	maxHealth: number,
];

/** Where the example match stands on mvm_decoy, in HU: the squad holding
 * the yard, a push with a giant and the bomb coming down the middle, and a
 * Tank behind it. */
const MERCS: readonly Stand[] = [
	{ x: -200, y: -300, yaw: 95 },
	{ x: -300, y: -450, yaw: 80 },
	{ x: 30, y: -990, yaw: 100 },
	{ x: 700, y: -1440, yaw: 150 },
	{ x: -770, y: 150, yaw: 40 },
];
/** A defender bot, a Sniper, beside the squad: on the radar, not on the
 * scoreboard. */
const BOT: Stand = { x: 420, y: -620, yaw: 110 };
const ROBOTS: readonly Robot[] = [
	["heavy", true, "heavy_deflector", -90, 760, 3180, 5000],
	["scout", false, "scout_bonk", -260, 560, 125, 125],
	["scout", false, "scout", 60, 520, 64, 125],
	["soldier", false, "soldier_buff", -140, 1050, 200, 200],
	["soldier", false, "soldier", 120, 1180, 151, 200],
	["pyro", false, "pyro_flare", -420, 900, 175, 175],
	["demoman", false, "demoknight", 380, 420, 38, 200],
	["sniper", false, "sniper_bow", -60, 1900, 125, 125],
	["heavy", false, "heavy_gru", 240, 880, 300, 300],
	["demoman", false, "sentry_buster", -560, 380, 2500, 2500],
	["medic", false, "medic_uber", -30, 900, 150, 150],
	["soldier", true, "soldier_spammer", 330, 1420, 3800, 3800],
];

/** One example match: what its mode changes in the answer and on the map. */
interface Scene {
	bot: Stand;
	match: Record<string, unknown> & { mapId: string };
	mercs: readonly Stand[];
	objective: Record<string, unknown>;
	robots: readonly Robot[];
}

const MISSION: Scene = {
	bot: BOT,
	match: {
		difficulty: "advanced",
		extraction: null,
		haul: 0,
		mapId: "mvm_decoy",
		missionTitle: "Disintegration",
		mode: "rift",
		playlistId: "missions",
		robotsLeft: 23,
		robotsTotal: 64,
		serverLabel: "Example Missions | Singapore",
		wave: 4,
		waveStars: [5, 4, 5],
		waves: 7,
	},
	mercs: MERCS,
	objective: {
		bomb: { carrierId: "robot-0", x: -90, y: 760 },
		hatch: { x: -130, y: -1780 },
		tanks: [{ health: 0.62, id: "tank-0", x: -90, y: 1500 }],
	},
	robots: ROBOTS,
};

/** The squad around the open Teleporter in Rottenburg's yard, with robots
 * coming up the street. */
const EXPEDITION: Scene = {
	bot: { x: 640, y: 2560, yaw: 330 },
	match: {
		difficulty: null,
		// Counted from each answer, so a page left open keeps its clock.
		get extraction() {
			return {
				closesAt: new Date(Date.now() + 45_000).toISOString(),
				inWaves: 0,
				open: true,
			};
		},
		haul: 860,
		mapId: "mvm_rottenburg",
		missionTitle: "",
		mode: "expedition",
		playlistId: "expeditions",
		robotsLeft: null,
		robotsTotal: null,
		serverLabel: "Example Expeditions | Singapore",
		wave: 12,
		waveStars: [],
		waves: null,
	},
	mercs: [
		{ x: -320, y: 2620, yaw: 340 },
		{ x: 140, y: 2560, yaw: 350 },
		{ x: 880, y: 2420, yaw: 300 },
		{ x: 1020, y: 1980, yaw: 270 },
		{ x: -560, y: 2240, yaw: 20 },
	],
	objective: { goals: [{ kind: "extract", x: -120, y: 2740 }] },
	robots: [
		["heavy", true, "heavy_deflector", 1040, 1450, 4120, 5000],
		["scout", false, "scout_bonk", 960, 1720, 125, 125],
		["soldier", false, "soldier_buff", 1100, 1180, 200, 200],
		["pyro", false, "pyro_flare", 1020, 820, 175, 175],
		["demoman", false, "demoknight", 1300, 480, 112, 200],
		["medic", false, "medic_uber", 1080, 1320, 150, 150],
		["sniper", false, "sniper_bow", 1560, -300, 125, 125],
	],
};

/** Upward's rails, start to end, read off its picture. */
const TRACK = [
	[-1960, -2300],
	[-1980, -2060],
	[-2120, -1640],
	[-2180, -1530],
	[-1500, -1530],
	[-1180, -1650],
	[-960, -1860],
	[-700, -1990],
	[0, -2040],
	[420, -2020],
	[560, -1880],
	[600, -1660],
	[760, -1550],
	[1180, -1530],
	[1420, -1370],
	[1560, -1180],
	[1560, -700],
	[1480, -140],
	[1640, -40],
	[1660, 260],
	[1880, 380],
	[1880, 860],
	[1720, 1060],
	[1220, 1080],
	[1020, 1300],
	[860, 1500],
	[500, 1540],
	[-60, 1530],
	[-460, 1420],
	[-560, 1220],
	[-760, 960],
	[-1030, 800],
	[-1030, -100],
	[-920, -560],
	[-700, -860],
	[-300, -960],
	[360, -950],
	[500, -760],
	[510, -540],
].map(([x, y]) => ({ x, y }));

/** The robots pushing the cart past Upward's second checkpoint. */
const PAYLOAD: Scene = {
	bot: { x: 1280, y: 1420, yaw: 330 },
	match: {
		difficulty: "intermediate",
		extraction: null,
		haul: 0,
		mapId: "pl_upward",
		missionTitle: "Big Apple Barricade",
		mode: "aot",
		playlistId: null,
		robotsLeft: 31,
		robotsTotal: 80,
		serverLabel: "Example Missions | Singapore",
		wave: 3,
		waveStars: [5, 4],
		waves: 6,
	},
	mercs: [
		{ x: 1500, y: 1240, yaw: 300 },
		{ x: 1080, y: 1580, yaw: 320 },
		{ x: 1980, y: 1080, yaw: 260 },
		{ x: 2200, y: 640, yaw: 200 },
		{ x: 620, y: 1720, yaw: 350 },
	],
	objective: {
		cart: { progress: 0.52, pushers: 3, x: 1880, y: 480 },
		objective: "payload",
		points: [
			{ index: 0, owner: "blu", x: 760, y: -1550 },
			{ index: 1, owner: "blu", x: 1640, y: -40 },
			{ index: 2, owner: "red", x: 500, y: 1540 },
			{ index: 3, owner: "red", x: 510, y: -540 },
		],
		track: TRACK,
	},
	robots: [
		["heavy", true, "heavy_deflector", 1800, 300, 2840, 5000],
		["scout", false, "scout_bonk", 2040, 560, 125, 125],
		["soldier", false, "soldier_buff", 1700, 560, 200, 200],
		["pyro", false, "pyro_flare", 2020, 260, 175, 175],
		["medic", false, "medic_uber", 1780, 80, 150, 150],
		["demoman", false, "demoknight", 1960, -380, 200, 200],
		["sniper", false, "sniper_bow", 1760, -900, 125, 125],
	],
};

/** Coastrock at the start of a wave: robots leave their two spawn rooms and
 * half the squad is still in its own. */
const WORKSHOP: Scene = {
	bot: { x: 1722, y: -306, yaw: 180 },
	match: {
		difficulty: "intermediate",
		extraction: null,
		haul: 0,
		mapId: "mvm_coastrock_rc3",
		missionTitle: "Example Mission",
		mode: "rift",
		playlistId: "missions",
		robotsLeft: 41,
		robotsTotal: 48,
		serverLabel: "Example Missions | Singapore",
		wave: 2,
		waveStars: [5],
		waves: 6,
	},
	mercs: [
		{ x: 3462, y: 1296, yaw: 200 },
		{ x: 3552, y: 924, yaw: 180 },
		{ x: 3354, y: 474, yaw: 170 },
		{ x: 2502, y: 1194, yaw: 230 },
		{ x: 2592, y: 54, yaw: 180 },
	],
	objective: { bomb: { carrierId: "robot-0", x: -438, y: 1434 } },
	robots: [
		["heavy", true, "heavy_deflector", -438, 1434, 4400, 5000],
		["scout", false, "scout_bonk", -366, 654, 125, 125],
		["soldier", false, "soldier_buff", -1416, 1674, 200, 200],
		["soldier", false, "soldier", -1038, 1434, 200, 200],
		["pyro", false, "pyro_flare", -1422, 912, 175, 175],
		["demoman", false, "demoknight", -978, 1062, 200, 200],
		["scout", false, "scout", -390, 114, 90, 125],
		["medic", false, "medic_uber", -558, 1314, 150, 150],
		["sniper", false, "sniper_bow", 522, -456, 125, 125],
	],
};

/** An Expedition on Fjord, one of TF2's own maps, with robots coming from the
 * blue side. */
const POOL: Scene = {
	bot: { x: -21, y: 448, yaw: 0 },
	match: {
		difficulty: null,
		extraction: null,
		haul: 420,
		mapId: "koth_fjord",
		missionTitle: "",
		mode: "expedition",
		playlistId: "expeditions",
		robotsLeft: null,
		robotsTotal: null,
		serverLabel: "Example Expeditions | Singapore",
		wave: 7,
		waveStars: [],
		waves: null,
	},
	mercs: [
		{ x: -196, y: -189, yaw: 20 },
		{ x: 189, y: -231, yaw: 10 },
		{ x: -266, y: 868, yaw: 300 },
		{ x: 364, y: 763, yaw: 330 },
		{ x: -476, y: 238, yaw: 0 },
	],
	objective: {},
	robots: [
		["heavy", true, "heavy_deflector", 994, 189, 4400, 5000],
		["scout", false, "scout_bonk", 574, 378, 125, 125],
		["soldier", false, "soldier_buff", 1344, 98, 200, 200],
		["pyro", false, "pyro_flare", 924, -427, 175, 175],
		["demoman", false, "demoknight", 1834, -427, 200, 200],
		["medic", false, "medic_uber", 1169, 273, 150, 150],
		["sniper", false, "sniper_bow", 2744, -1862, 125, 125],
	],
};

const SCENES: Readonly<Record<string, Scene | undefined>> = {
	1: MISSION,
	expedition: EXPEDITION,
	payload: PAYLOAD,
	pool: POOL,
	workshop: WORKSHOP,
};
const scene = SCENES[process.env.MOCK_LIVE ?? ""];

function radar({ bot, match, mercs, objective, robots }: Scene) {
	return {
		at: new Date().toISOString(),
		...objective,
		mapId: match.mapId,
		players: [
			...mercs.map((spot, index) => ({
				...spot,
				alive: index !== 3,
				classId: SQUAD[index]?.classId ?? null,
				health: SQUAD[index]?.health[0],
				id: `example-${index}`,
				maxHealth: SQUAD[index]?.health[1],
				team: "red",
			})),
			{
				...bot,
				alive: true,
				bot: true,
				classId: "sniper",
				health: 125,
				id: "example-bot",
				maxHealth: 125,
				team: "red",
			},
		],
		robots: robots.map(
			([classId, giant, icon, x, y, health, maxHealth], index) => ({
				classId,
				giant,
				health,
				icon,
				id: `robot-${index}`,
				maxHealth,
				x,
				y,
				yaw: 270,
			})
		),
		wave: match.wave,
	};
}

export function handleMockLive(
	pathname: string,
	signedIn: boolean
): MockAnswer | null {
	if (!scene || pathname !== "/api/renown/live") {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	return ok({
		match: {
			connectAddress: "203.0.113.10:27015",
			contracts: [],
			...scene.match,
			ducksEarned: 3,
			location: "sin",
			maxPlayers: 6,
			phase: "wave",
			players: SQUAD.map((merc, index) => ({
				alive: index !== 3,
				assists: merc.kad[1],
				avatarUrl: merc.avatarUrl,
				bot: false,
				classId: merc.classId,
				credits: 2100 - index * 120,
				damage: merc.damage,
				deaths: merc.kad[2],
				displayName: merc.name,
				healing: merc.classId === "medic" ? 41_300 : 0,
				id: `example-${index}`,
				isYou: index === 0,
				kills: merc.kad[0],
				ping: merc.ping,
				score: merc.score,
				seasonLevel: 12 + index * 3,
				support: 900 + index * 210,
				tankDamage: merc.classId === "heavy" ? 18_400 : 2100,
			})),
			radar: radar(scene),
			serverId: "example-sg-01",
			startedAt: new Date(startedAt).toISOString(),
			updatedAt: new Date().toISOString(),
			xpEarned: 1240,
		},
	});
}
