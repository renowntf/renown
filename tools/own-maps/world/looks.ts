// The places that have left the grey blocks behind. Each is built from its
// own parts of places.ts, so it stays where the plan has it. A place that is
// not here yet stands in grey.

import type { Point, Solid, Vec } from "../solids";
import type { Entity } from "../vmf";
import { badlands } from "./looks/badlands";
import { dustbowl } from "./looks/dustbowl";
import type { Light, Look } from "./looks/kit";
import { twofort } from "./looks/twofort";
import type { Place, PlaceKey } from "./places";
import { propEntity } from "./props";

const BUILT: Partial<Record<PlaceKey, (place: Place) => Look>> = {
	"2fort": twofort,
	badlands,
	dustbowl,
};

function moved(solid: Solid, [east, north]: Point): Solid {
	return {
		faces: solid.faces.map((face) => ({
			...face,
			points: face.points.map(
				([x, y, z]): Vec => [x + east, y + north, z]
			),
		})),
	};
}

/** What a place looks like, where it stands. Nothing for a grey one. */
export function lookOf(place: Place): Look | undefined {
	const look = BUILT[place.key]?.(place);
	if (!look) {
		return;
	}
	const [east, north] = place.at;
	const to = <One extends Light | Look["props"][number]>(one: One): One => ({
		...one,
		at: [one.at[0] + east, one.at[1] + north, one.at[2]],
	});
	return {
		lights: look.lights.map(to),
		props: look.props.map(to),
		solids: look.solids.map((solid) => moved(solid, place.at)),
	};
}

/** Its models and lamps, for the compiler. */
export const entitiesOf = ({ lights, props }: Look): Entity[] => [
	...props.map(propEntity),
	...lights.map(({ at, colour }) => ({
		keys: {
			_light: colour,
			_lightHDR: "-1 -1 -1 1",
			_lightscaleHDR: 1,
			_quadratic_attn: 1,
			classname: "light",
			origin: at.map((value) => Math.round(value)).join(" "),
		},
	})),
];
