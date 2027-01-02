import { describe, expect, test } from "bun:test";

import { hull, type Point, type Vec } from "../solids";
import { closed, fromLine } from "../terrain";
import { inTheWay } from "./check";
import { Ground } from "./ground";
import { hills, inside } from "./hills";
import { entitiesOf, lookOf } from "./looks";
import { makeMap } from "./map";
import { MESAS } from "./mesas";
import { PLACES, type Place, type PlaceKey, partRing } from "./places";
import {
	MODELS,
	type Prop,
	prop,
	propEntity,
	propHeights,
	propRing,
} from "./props";
import { BOMB_PATH, LINES_OF_RAIL, ROAD_WIDTH, ROADS } from "./routes";

const DRESSED = PLACES.flatMap((place) => {
	const look = lookOf(place);
	return look ? [{ look, place }] : [];
});

/** A tank goes under anything that starts this high. */
const TANK_HIGH = 260;
/** Nobody trips over less. */
const STEP = 18;
/** Roofs and door frames stand out of the part by so much. */
const EDGE = 16.5;

const nameOf = ({ at, model }: Prop, place: Place): string =>
	`${place.key} ${model} ${at[0] - place.at[0]} ${at[1] - place.at[1]}`;

/** Does it stop a robot at this height? */
const isInReach = ([low, high]: readonly [number, number]): boolean =>
	low < TANK_HIGH && high > STEP;

const ringOf = (points: readonly Vec[]): Point[] =>
	hull(points.map(([x, y]): Point => [x, y]));

const isOnAWay = (ring: readonly Point[]): boolean =>
	ROADS.some(({ line }) => inTheWay(ring, line, ROAD_WIDTH / 2)) ||
	inTheWay(ring, BOMB_PATH, 170);

const isOnRails = (ring: readonly Point[]): boolean =>
	LINES_OF_RAIL.some((line) => inTheWay(ring, line, 90));

describe("the places with a look of their own", () => {
	test("2Fort, Badlands and Dustbowl have left the grey blocks behind", () => {
		const keys: PlaceKey[] = ["2fort", "badlands", "dustbowl"];
		expect(DRESSED.map(({ place }) => place.key).sort()).toEqual(keys);
	});

	test("every wall stays in the part of the plan it was built from", () => {
		for (const { look, place } of DRESSED) {
			const rings = place.parts.map((part) => partRing(place, part));
			const isIn = (x: number, y: number) =>
				rings.some(
					(ring) => inside(x, y, ring) || fromLine(x, y, closed(ring)) < EDGE
				);
			const out = look.solids
				.flatMap(({ faces }) => faces.flatMap(({ points }) => points))
				.filter(([x, y]) => !isIn(x, y));
			expect([place.key, out]).toEqual([place.key, []]);
		}
	});

	test("nothing in reach stands on a road, the rails or the bomb path", () => {
		for (const { look, place } of DRESSED) {
			for (const { faces } of look.solids) {
				const points = faces.flatMap((face) => face.points);
				const heights = points.map(([, , z]) => z);
				if (isInReach([Math.min(...heights), Math.max(...heights)])) {
					const ring = ringOf(points);
					expect(isOnAWay(ring) || isOnRails(ring)).toBe(false);
				}
			}
			const wrong = look.props.filter((one) => {
				// The bridge is the road, and the wagon belongs on the rails.
				if (!MODELS[one.model].isSolid || one.model.startsWith("bridge")) {
					return false;
				}
				const ring = propRing(one);
				return (
					isInReach(propHeights(one)) &&
					(isOnAWay(ring) || (one.model !== "oreWagon" && isOnRails(ring)))
				);
			});
			expect(wrong.map((one) => nameOf(one, place))).toEqual([]);
		}
	});

	test("the bridge of 2Fort is as wide as its part, and its floor is level", () => {
		const place = PLACES.find(({ key }) => key === "2fort") as Place;
		const deck = place.parts.find(({ heights }) => heights[0] < 0);
		for (const model of ["bridgeCover", "bridgeSides"] as const) {
			const { box } = MODELS[model];
			expect(box[3] - box[0]).toBeLessThanOrEqual(deck?.size[0] ?? 0);
			expect(box[4] - box[1]).toBeLessThanOrEqual(deck?.size[1] ?? 0);
		}
		const floor = (lookOf(place)?.solids ?? []).filter(({ faces }) =>
			faces.every(({ points }) => points.every(([, , z]) => z < STEP))
		);
		expect(floor).toHaveLength(1);
	});

	test("what stands on the ground stands on level ground, outside the mesas", () => {
		const ground = new Ground(hills());
		for (const { look, place } of DRESSED) {
			const wrong = look.props
				.filter(({ at, model }) => at[2] < 60 && !model.startsWith("bridge"))
				.filter(
					({ at: [x, y] }) =>
						Math.abs(ground.at(x, y)) > STEP ||
						MESAS.some(({ ring }) => inside(x, y, ring))
				);
			expect(wrong.map((one) => nameOf(one, place))).toEqual([]);
		}
	});

	test("nobody appears in a model", () => {
		const solid = DRESSED.flatMap(({ look }) => look.props).filter(
			({ model }) => MODELS[model].isSolid
		);
		for (const { keys } of makeMap().entities) {
			if (keys.classname === "info_player_teamspawn") {
				const [x = 0, y = 0] = String(keys.origin).split(" ").map(Number);
				for (const one of solid) {
					const ring = propRing(one);
					expect(
						inside(x, y, ring) || fromLine(x, y, closed(ring)) < 40
					).toBe(false);
				}
			}
		}
	});

	test("a place that moves in the plan takes its look along", () => {
		const { look, place } = DRESSED[0] as (typeof DRESSED)[number];
		const moved = lookOf({ ...place, at: [place.at[0] + 500, place.at[1]] });
		expect(moved?.props.map(({ at }) => at[0])).toEqual(
			look.props.map(({ at }) => at[0] + 500)
		);
		expect(moved?.solids[0]?.faces[0]?.points[0]?.[0]).toBeCloseTo(
			(look.solids[0]?.faces[0]?.points[0]?.[0] ?? 0) + 500,
			3
		);
	});
});

describe("models", () => {
	test("a turned model has a turned box", () => {
		const [x0, y0, , x1, y1] = MODELS.pickup.box;
		const ring = propRing(prop("pickup", [100, 0, 0], 90));
		const [xs, ys] = [ring.map(([x]) => x), ring.map(([, y]) => y)];
		expect(Math.min(...xs)).toBeCloseTo(100 - y1, 3);
		expect(Math.max(...xs)).toBeCloseTo(100 - y0, 3);
		expect(Math.min(...ys)).toBeCloseTo(x0, 3);
		expect(Math.max(...ys)).toBeCloseTo(x1, 3);
	});

	test("one in the way stops players, a shrub does not", () => {
		expect(propEntity(prop("crate", [0, 0, 0])).keys.solid).toBe(6);
		expect(propEntity(prop("shrub", [0, 0, 0])).keys.solid).toBe(0);
	});

	test("small ones fade away far off, the bridge never does", () => {
		expect(propEntity(prop("crate", [0, 0, 0])).keys.fademaxdist).toBe(3400);
		expect(propEntity(prop("bridgeCover", [0, 0, 0])).keys.fademaxdist).toBe(0);
	});

	test("every model and lamp of a look is in the map once", () => {
		const all = DRESSED.flatMap(({ look }) => entitiesOf(look));
		const found = makeMap().entities.filter(({ keys }) =>
			["light", "prop_static"].includes(String(keys.classname))
		);
		expect(found).toEqual(all);
	});
});
