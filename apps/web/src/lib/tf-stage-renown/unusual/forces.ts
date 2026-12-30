// What pushes a system's particles and what holds them back, by TF2's names.
// Movement Basic (operators.ts) asks these for every particle.

import { num, type Step, vecOf } from "./effect";
import { type Live, type Particle, pointOf, turned } from "./live";
import {
	isZero,
	lengthOf,
	lerp,
	noise,
	part,
	unit,
	type Vec,
	vec,
} from "./math";

/** Adds to a particle's push, in inches a second each second. */
export type Force = (particle: Particle, live: Live, push: Vec) => void;

/** Puts a particle back where it may be; true when it had to. */
export type Constraint = (particle: Particle, live: Live) => boolean;

/**
 * How strong an operator is at a time of its system: TF2 lets one fade in
 * and out, and start over after every `operator fade oscillate` seconds (its
 * other times are then shares of that).
 */
export function strengthOf(step: Step): (time: number) => number {
	const again = num(step, "operator fade oscillate");
	const inFrom = num(step, "operator start fadein");
	const inTo = num(step, "operator end fadein");
	const outFrom = num(step, "operator start fadeout");
	const outTo = num(step, "operator end fadeout");
	return (time) => {
		const now = again > 0 ? (time / again) % 1 : time;
		if (now < inFrom) {
			return 0;
		}
		const come = inTo > 0 ? part(now, inFrom, inTo) : 1;
		return outTo > 0 ? come * (1 - part(now, outFrom, outTo)) : come;
	};
}

function randomForce(step: Step): Force {
	const strength = strengthOf(step);
	const [low, high] = [vecOf(step, "min force"), vecOf(step, "max force")];
	return (_particle, live, push) => {
		const much = strength(live.time);
		push.x += lerp(low.x, high.x, live.rand()) * much;
		push.y += lerp(low.y, high.y, live.rand()) * much;
		push.z += lerp(low.z, high.z, live.rand()) * much;
	};
}

function twist(step: Step): Force {
	const strength = strengthOf(step);
	const amount = num(step, "amount of force");
	const line = unit(vecOf(step, "twist axis"));
	const local = num(step, "object local space axis 0/1") !== 0;
	return (particle, live, push) => {
		const point = pointOf(live, 0);
		const axis = local ? turned(point, line) : line;
		const { pos } = particle;
		const [x, y, z] = [
			pos.x - point.at.x,
			pos.y - point.at.y,
			pos.z - point.at.z,
		];
		const along = x * axis.x + y * axis.y + z * axis.z;
		const out = unit(
			vec(x - axis.x * along, y - axis.y * along, z - axis.z * along)
		);
		const much = amount * strength(live.time);
		push.x += (out.y * axis.z - out.z * axis.y) * much;
		push.y += (out.z * axis.x - out.x * axis.z) * much;
		push.z += (out.x * axis.y - out.y * axis.x) * much;
	};
}

function pull(step: Step): Force {
	const strength = strengthOf(step);
	const amount = num(step, "amount of force");
	const falloff = num(step, "falloff power");
	const index = num(step, "control point number");
	return ({ pos }, live, push) => {
		const { at } = pointOf(live, index);
		const way = vec(at.x - pos.x, at.y - pos.y, at.z - pos.z);
		const away = lengthOf(way);
		if (away < 0.01) {
			return;
		}
		const much = (amount * strength(live.time)) / away ** (falloff + 1);
		push.x += way.x * much;
		push.y += way.y * much;
		push.z += way.z * much;
	};
}

function keepDistance(step: Step): Constraint {
	const index = num(step, "control point number");
	const least = num(step, "minimum distance");
	const most = num(step, "maximum distance");
	const middle = vecOf(step, "offset of center");
	return ({ pos }, live) => {
		const { at } = pointOf(live, index);
		const from = vec(at.x + middle.x, at.y + middle.y, at.z + middle.z);
		const way = vec(pos.x - from.x, pos.y - from.y, pos.z - from.z);
		const away = lengthOf(way);
		const goal = Math.min(Math.max(away, least), most);
		if (goal === away) {
			return false;
		}
		const out = isZero(way) ? vec(0, 0, 1) : unit(way);
		pos.x = from.x + out.x * goal;
		pos.y = from.y + out.y * goal;
		pos.z = from.z + out.z * goal;
		return true;
	};
}

function keepInFront(step: Step): Constraint {
	const index = num(step, "control point number");
	const inWorld = num(step, "global origin") !== 0;
	const place = vecOf(step, "plane point");
	const line = unit(vecOf(step, "plane normal"));
	const fixed = num(step, "global normal") !== 0;
	return ({ pos }, live) => {
		const point = pointOf(live, index);
		const at = inWorld ? vec() : point.at;
		const out = fixed ? line : turned(point, line);
		const behind =
			(pos.x - at.x - place.x) * out.x +
			(pos.y - at.y - place.y) * out.y +
			(pos.z - at.z - place.z) * out.z;
		if (behind >= 0) {
			return false;
		}
		pos.x -= out.x * behind;
		pos.y -= out.y * behind;
		pos.z -= out.z * behind;
		return true;
	};
}

export const FORCES: Readonly<Record<string, (step: Step) => Force>> = {
	"Pull towards control point": pull,
	"random force": randomForce,
	"twist around axis": twist,
};

export const CONSTRAINTS: Readonly<Record<string, (step: Step) => Constraint>> =
	{
		// The merc's stage has no world to hit.
		"Collision via traces": () => () => false,
		"Constrain distance to control point": keepDistance,
		"Prevent passing through a plane": keepInFront,
	};

/** How many particles a step brings in, as TF2's three emitters count. */
export type Emitter = (time: number, dt: number) => number;

/** Between its start and its end; one with no duration never ends. */
function working(step: Step) {
	const from = num(step, "emission_start_time");
	const lasts = num(step, "emission_duration");
	return (time: number) => time >= from && (lasts <= 0 || time < from + lasts);
}

/** Whole particles out of a rate that is seldom a whole number a step. */
function steady(rate: (time: number) => number, on: (time: number) => boolean) {
	let owed = 0;
	return (time: number, dt: number) => {
		if (!on(time)) {
			return 0;
		}
		owed += rate(time) * dt;
		const whole = Math.floor(owed);
		owed -= whole;
		return whole;
	};
}

export const EMITTERS: Readonly<Record<string, (step: Step) => Emitter>> = {
	emit_continuously: (step) => {
		const rate = num(step, "emission_rate");
		const strength = strengthOf(step);
		return steady((time) => rate * strength(time), working(step));
	},
	emit_instantaneously: (step) => {
		const from = num(step, "emission_start_time");
		let left = num(step, "num_to_emit");
		return (time) => {
			const now = time >= from ? left : 0;
			left -= now;
			return now;
		};
	},
	"emit noise": (step) => {
		const [low, high] = [
			num(step, "emission minimum"),
			num(step, "emission maximum"),
		];
		const scale = num(step, "time noise coordinate scale");
		const strength = strengthOf(step);
		return steady(
			(time) =>
				lerp(low, high, noise(time * scale, 0.5, 0.5)) * strength(time),
			working(step)
		);
	},
};
