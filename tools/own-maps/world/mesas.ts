// The mesas of Badlands: flat-topped rocks between its seven roads. All seven
// meet on open ground, so without them one sees down every road at once, and
// TF2 draws all of it. Each mesa has a core of sky from the floor to the top of
// the world: that is what hides the land behind it. The roads, the rails and
// the robots' paths stay free (check.ts), a pipeline goes through the rock.

import {
	between,
	NODRAW,
	type Point,
	SKYBOX,
	type Skin,
	type Solid,
	type Vec,
} from "../solids";
import { CEILING, FLOOR } from "./ground";

export interface Mesa {
	at: Point;
	/** Half its width, east and north. */
	half: Point;
	height: number;
	/** What it stands between. */
	key: string;
	/** The foot of the rock, counterclockwise. */
	ring: Point[];
}

/** How much of the foot is left at each height, from 0 to 1 of the rock. */
const LEDGES = [
	{ foot: 1, from: 0, to: 0.58, top: 0.975 },
	{ foot: 0.955, from: 0.58, to: 1, top: 0.945 },
] as const;
/** The sky inside stays behind the rock all the way up. */
const CORE = 0.94;
/** The rock goes this far into the ground, which swells a little under 0. */
const SUNK = 96;
const ROCK: Skin = { bottom: NODRAW, lightmap: 32, side: "nature/rockwall010" };

const mesa = (key: string, height: number, ring: Point[]): Mesa => {
	const [xs, ys] = [ring.map(([x]) => x), ring.map(([, y]) => y)];
	const [west, east] = [Math.min(...xs), Math.max(...xs)];
	const [south, north] = [Math.min(...ys), Math.max(...ys)];
	return {
		at: [(west + east) / 2, (south + north) / 2],
		half: [(east - west) / 2, (north - south) / 2],
		height,
		key,
		ring,
	};
};

export const MESAS: readonly Mesa[] = [
	mesa("behind the spire, west", 1180, [
		[-1900, 2850],
		[-1750, 1560],
		[-1250, 1450],
		[400, 1450],
		[400, 3300],
	]),
	mesa("behind the spire, east", 980, [
		[400, 3300],
		[400, 1450],
		[1000, 1150],
		[1650, 1370],
		[1700, 2000],
		[1000, 3300],
	]),
	mesa("north of the road to Gravel Pit", 860, [
		[2050, 1700],
		[4100, 1750],
		[4250, 2150],
		[2050, 2150],
	]),
	mesa("between that road and the rails", 700, [
		[2350, 820],
		[4250, 760],
		[4200, 1030],
		[2700, 985],
	]),
	mesa("between the rails and the road to Upward", 900, [
		[1700, -180],
		[2700, -340],
		[4100, -130],
		[4550, -50],
		[4400, 190],
		[3000, 380],
		[1700, 410],
	]),
	mesa("between Upward and Dustbowl", 1060, [
		[1420, -735],
		[2800, -2400],
		[3500, -2200],
		[3600, -920],
	]),
	mesa("south of the road to Upward", 900, [
		[4300, -1100],
		[6500, -1800],
		[7000, -1300],
		[6000, -740],
		[4900, -660],
	]),
	mesa("before the mine town", 940, [
		[4750, -4100],
		[5150, -4780],
		[5900, -4780],
		[5900, -4100],
	]),
	mesa("between Dustbowl and Badwater", 1020, [
		[480, -2300],
		[600, -2900],
		[2200, -2750],
		[1500, -2000],
		[950, -1630],
		[500, -1760],
	]),
	mesa("between Badwater and Well", 1100, [
		[-2250, -2080],
		[-1500, -2900],
		[-500, -2950],
		[-150, -2100],
		[-130, -1720],
		[-1250, -1510],
		[-1950, -1800],
	]),
	mesa("south of the road to Well", 860, [
		[-4250, -3100],
		[-3900, -3400],
		[-2700, -2800],
		[-2700, -2150],
		[-3750, -2450],
	]),
	mesa("between Well and Granary", 820, [
		[-3900, -1650],
		[-2700, -1400],
		[-1950, -1060],
		[-3600, -740],
	]),
	mesa("south of the road to Granary", 980, [
		[-6300, -800],
		[-4000, -800],
		[-4400, -420],
		[-5400, 20],
		[-6100, -160],
	]),
	mesa("between Granary and 2Fort, near", 1060, [
		[-2400, -360],
		[-1700, -240],
		[-1700, 900],
		[-2400, 1160],
	]),
	mesa("between Granary and 2Fort, far", 900, [
		[-4700, 460],
		[-3000, -160],
		[-2900, 1300],
		[-4700, 1920],
	]),
	mesa("before 2Fort's south gate", 940, [
		[-7000, 2600],
		[-6170, 2400],
		[-6170, 3500],
		[-6900, 3700],
	]),
];

const drawn = ({ at, ring }: Mesa, part: number, z: number): Vec[] =>
	ring.map(([x, y]) => [
		at[0] + (x - at[0]) * part,
		at[1] + (y - at[1]) * part,
		z,
	]);

/** What hides the land behind a mesa, seen from above. */
export const coreOf = (one: Mesa): Point[] =>
	drawn(one, CORE, 0).map(([x, y]) => [x, y]);

/** The rock one sees. */
export const rocks = (): Solid[] =>
	MESAS.flatMap((one) =>
		LEDGES.map(({ foot, from, to, top }) =>
			between(
				drawn(one, foot, from === 0 ? -SUNK : from * one.height),
				drawn(one, top, to * one.height),
				ROCK
			)
		)
	);

/** The sky inside the rocks. Part of the world: detail would hide nothing. */
export const cores = (): Solid[] =>
	MESAS.map((one) =>
		between(drawn(one, CORE, FLOOR), drawn(one, CORE, CEILING), {
			side: SKYBOX,
		})
	);
