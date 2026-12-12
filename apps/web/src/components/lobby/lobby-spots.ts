// Where the squad stands on each MvM map's live scene (map-scene.ts), fixed
// by hand from the real map geometry so it never stands in a wall, on a
// ledge or in a prop: one or more spots per map, and the squad's formation
// around a spot. Hammer units (HU, Source's own units: z up, yaw in degrees
// from +x towards +y). lobby-spots-geometry.test.ts checks every squad size
// on every spot against the map's .glb.
//
// A spot is where the front merc's feet are, and its yaw is the way the
// squad faces: towards the camera, which stands in front of them looking
// back. Every map the lobby draws (MAP_SCENES in map-backdrop.tsx) must
// have a spot here, which the test checks, so the lobby never stands a
// squad on a spot from the untested ray search of map-scene-spots.ts.

import {
	LOBBY_FRONT_MAX,
	lineupRanks,
	placeInRanks,
} from "../squad/lineup-rows";

export interface LobbySpot {
	/** "<map>:<name>". */
	id: string;
	map: string;
	/** The front merc's feet on the map's floor, in HU. */
	origin: readonly [number, number, number];
	/** The way the squad faces, in degrees from +x towards +y. */
	yaw: number;
}

/** One lineup column in HU: a Medic is 82 HU tall and 1.28 columns
 * (lineup-stage-sizes.ts MERC_HEIGHT), and a hull is 48 HU wide, so mercs a
 * column apart have room between them. */
const COLUMN = 64;
/** How far the front merc stands ahead of the rest of the front rank (the
 * lineup's half column step, lineup-stage-sizes.ts columnDepth). */
const HERO_STEP = 32;
/** How far back every other merc of a rank stands (the lineup's stagger). */
const STAGGER = 15;
/** How far back each rank stands behind the one in front. */
const RANK_DEPTH = 80;

/** The squad's formation around a spot for a squad of `size`, as
 * [forward, right] in HU from the spot along its yaw: the lineup's own
 * ranks (lineup-rows.ts, as the home lobby stands them), in the lineup's
 * order of places. The front rank holds up to five with the merc in the
 * middle a step ahead on the spot itself, each rank behind opens around
 * the middle so every face shows, and every merc stands at least 56 HU
 * from the next. */
export function slotOffsets(size: number): [number, number][] {
	const ranks = lineupRanks(size, LOBBY_FRONT_MAX, true);
	const front = ranks[0] ?? 1;
	// A front rank with a merc in its middle has them a step ahead; a pair
	// stands on the spot's line.
	const step = front % 2 === 1 ? HERO_STEP : 0;
	return placeInRanks(ranks, true).map((place): [number, number] => {
		const across = place.spot - (place.size - 1) / 2 + place.nudge;
		const middle = place.rank === 0 && across === 0 && front % 2 === 1;
		const back = middle
			? 0
			: place.rank * RANK_DEPTH + step + (place.spot % 2 === 1 ? STAGGER : 0);
		return [back === 0 ? 0 : -back, across * COLUMN];
	});
}

/** The spots, found by a search over each map's floor near its spectator
 * shots: every squad size from 1 to 10 clear of the map and on its floor,
 * with room in front for the camera and a view past the squad. */
export const LOBBY_SPOTS: readonly LobbySpot[] = [
	{
		id: "mvm_area_52_rc4:view-1",
		map: "mvm_area_52_rc4",
		origin: [-4048, -1328, -704],
		yaw: 7,
	},
	{
		id: "mvm_area_52_rc4:view-2",
		map: "mvm_area_52_rc4",
		origin: [-624, 592, -448],
		yaw: -67,
	},
	{
		id: "mvm_badwater_final:view-1",
		map: "mvm_badwater_final",
		origin: [112, -1984, 128],
		yaw: -95,
	},
	{
		id: "mvm_badwater_final:view-2",
		map: "mvm_badwater_final",
		origin: [-1120, -880, 128],
		yaw: -75,
	},
	{
		id: "mvm_bigrock:view-1",
		map: "mvm_bigrock",
		origin: [-176, -1680, 384],
		yaw: -107,
	},
	{
		id: "mvm_bigrock:view-2",
		map: "mvm_bigrock",
		origin: [256, -2064, 448],
		yaw: -77,
	},
	{
		id: "mvm_bigrock:view-3",
		map: "mvm_bigrock",
		origin: [0, -1296, 384],
		yaw: -92,
	},
	{
		id: "mvm_coaltown:view-1",
		map: "mvm_coaltown",
		origin: [-896, 32, 448],
		yaw: -129,
	},
	{
		id: "mvm_coaltown:view-2",
		map: "mvm_coaltown",
		origin: [-704, 512, 448],
		yaw: -144,
	},
	{
		id: "mvm_coaltown:view-3",
		map: "mvm_coaltown",
		origin: [384, -1776, 355],
		yaw: 11,
	},
	{
		id: "mvm_coastrock_rc3:view-1",
		map: "mvm_coastrock_rc3",
		origin: [-320, 1120, 64],
		yaw: -77,
	},
	{
		id: "mvm_decoy:view-1",
		map: "mvm_decoy",
		origin: [-112, -320, 580],
		yaw: -106,
	},
	{
		id: "mvm_decoy:view-2",
		map: "mvm_decoy",
		origin: [-352, 336, 355],
		yaw: -106,
	},
	{
		id: "mvm_decoy:view-3",
		map: "mvm_decoy",
		origin: [64, 288, 355],
		yaw: -91,
	},
	{
		id: "mvm_downtown_final4b:view-1",
		map: "mvm_downtown_final4b",
		origin: [3888, -96, -128],
		yaw: 179,
	},
	{
		id: "mvm_downtown_final4b:view-2",
		map: "mvm_downtown_final4b",
		origin: [3456, -112, -128],
		yaw: 179,
	},
	{
		id: "mvm_ghost_town:view-1",
		map: "mvm_ghost_town",
		origin: [-896, 32, 448],
		yaw: -129,
	},
	{
		id: "mvm_ghost_town:view-2",
		map: "mvm_ghost_town",
		origin: [-720, 496, 448],
		yaw: -144,
	},
	{
		id: "mvm_ghost_town:view-3",
		map: "mvm_ghost_town",
		origin: [384, -1776, 355],
		yaw: 11,
	},
	{
		id: "mvm_giza_b7:view-1",
		map: "mvm_giza_b7",
		origin: [-96, 16, 256],
		yaw: -110,
	},
	{
		id: "mvm_giza_b7:view-2",
		map: "mvm_giza_b7",
		origin: [-2304, -4400, 61],
		yaw: 27,
	},
	{
		id: "mvm_giza_b7:view-3",
		map: "mvm_giza_b7",
		origin: [-32, -3328, 144],
		yaw: -54,
	},
	{
		id: "mvm_intersection:view-1",
		map: "mvm_intersection",
		origin: [-1360, 912, -96],
		yaw: 143,
	},
	{
		id: "mvm_intersection:view-2",
		map: "mvm_intersection",
		origin: [-1264, 16, -96],
		yaw: -124,
	},
	{
		id: "mvm_intersection:view-3",
		map: "mvm_intersection",
		origin: [-992, 480, -80],
		yaw: -124,
	},
	{
		id: "mvm_isolation_rc3:view-1",
		map: "mvm_isolation_rc3",
		origin: [-896, 2112, -32],
		yaw: -165,
	},
	{
		id: "mvm_isolation_rc3:view-2",
		map: "mvm_isolation_rc3",
		origin: [-288, 2176, -16],
		yaw: -165,
	},
	{
		id: "mvm_isolation_rc3:view-3",
		map: "mvm_isolation_rc3",
		origin: [1232, 560, -302],
		yaw: 90,
	},
	{
		id: "mvm_mannhattan:view-1",
		map: "mvm_mannhattan",
		origin: [256, -2352, -239],
		yaw: 45,
	},
	{
		id: "mvm_mannhattan:view-2",
		map: "mvm_mannhattan",
		origin: [32, -2800, -240],
		yaw: -25,
	},
	{
		id: "mvm_mannhattan:view-3",
		map: "mvm_mannhattan",
		origin: [512, -2912, -64],
		yaw: 33,
	},
	{
		id: "mvm_mannworks:view-1",
		map: "mvm_mannworks",
		origin: [1104, 400, 257],
		yaw: -87,
	},
	{
		id: "mvm_mannworks:view-2",
		map: "mvm_mannworks",
		origin: [1184, 800, 257],
		yaw: -72,
	},
	{
		id: "mvm_meltdown_rc7:view-1",
		map: "mvm_meltdown_rc7",
		origin: [128, 4384, 64],
		yaw: -45,
	},
	{
		id: "mvm_meltdown_rc7:view-2",
		map: "mvm_meltdown_rc7",
		origin: [176, 2992, 0],
		yaw: -45,
	},
	{
		id: "mvm_meltdown_rc7:view-3",
		map: "mvm_meltdown_rc7",
		origin: [-240, 3200, 0],
		yaw: -60,
	},
	{
		id: "mvm_metro_rc4:view-1",
		map: "mvm_metro_rc4",
		origin: [-2192, 1968, 0],
		yaw: -86,
	},
	{
		id: "mvm_metro_rc4:view-2",
		map: "mvm_metro_rc4",
		origin: [-2096, 1104, 320],
		yaw: -56,
	},
	{
		id: "mvm_metro_rc4:view-3",
		map: "mvm_metro_rc4",
		origin: [-1760, 1344, 64],
		yaw: -41,
	},
	{
		id: "mvm_newnormandy:view-1",
		map: "mvm_newnormandy",
		origin: [-16, -1024, -234],
		yaw: 120,
	},
	{
		id: "mvm_newnormandy:view-2",
		map: "mvm_newnormandy",
		origin: [592, 2896, 148],
		yaw: -30,
	},
	{
		id: "mvm_newnormandy:view-3",
		map: "mvm_newnormandy",
		origin: [944, 2704, 148],
		yaw: -30,
	},
	{
		id: "mvm_rottenburg:view-1",
		map: "mvm_rottenburg",
		origin: [1040, 1648, -208],
		yaw: 172,
	},
	{
		id: "mvm_rottenburg:view-2",
		map: "mvm_rottenburg",
		origin: [2336, 1344, -212],
		yaw: 52,
	},
	{
		id: "mvm_sequoia_rc8:view-1",
		map: "mvm_sequoia_rc8",
		origin: [-2240, -832, -215],
		yaw: 111,
	},
	{
		id: "mvm_sequoia_rc8:view-2",
		map: "mvm_sequoia_rc8",
		origin: [-368, -96, -88],
		yaw: 111,
	},
	{
		id: "mvm_sequoia_rc8:view-3",
		map: "mvm_sequoia_rc8",
		origin: [-2064, -1248, -215],
		yaw: 96,
	},
	{
		id: "mvm_spacepost_rc1b:view-1",
		map: "mvm_spacepost_rc1b",
		origin: [0, -80, -224],
		yaw: -120,
	},
	{
		id: "mvm_spacepost_rc1b:view-2",
		map: "mvm_spacepost_rc1b",
		origin: [4064, 864, -64],
		yaw: 75,
	},
	{
		id: "mvm_spacepost_rc1b:view-3",
		map: "mvm_spacepost_rc1b",
		origin: [-336, -528, -485],
		yaw: -165,
	},
	{
		id: "mvm_underground_rc4:view-1",
		map: "mvm_underground_rc4",
		origin: [320, 3712, -180],
		yaw: 59,
	},
	{
		id: "mvm_underworld_rc3:view-1",
		map: "mvm_underworld_rc3",
		origin: [320, 3712, -181],
		yaw: 59,
	},
	{
		id: "mvm_waterfront_rc4:view-1",
		map: "mvm_waterfront_rc4",
		origin: [-560, -880, 384],
		yaw: -148,
	},
	{
		id: "mvm_waterfront_rc4:view-2",
		map: "mvm_waterfront_rc4",
		origin: [-1376, -192, 320],
		yaw: -159,
	},
	{
		id: "mvm_waterfront_rc4:view-3",
		map: "mvm_waterfront_rc4",
		origin: [816, -208, 64],
		yaw: -85,
	},
	{
		id: "mvm_yucatan_rc4:view-1",
		map: "mvm_yucatan_rc4",
		origin: [-736, 4672, 56],
		yaw: 94,
	},
	{
		id: "mvm_yucatan_rc4:view-2",
		map: "mvm_yucatan_rc4",
		origin: [-256, -960, 56],
		yaw: 91,
	},
	{
		id: "mvm_yucatan_rc4:view-3",
		map: "mvm_yucatan_rc4",
		origin: [-208, -1744, 52],
		yaw: 91,
	},
];

/** A map's spots, in the order the lobby picks them by mission. */
export function lobbySpotsOf(map: string): readonly LobbySpot[] {
	return LOBBY_SPOTS.filter((spot) => spot.map === map);
}
