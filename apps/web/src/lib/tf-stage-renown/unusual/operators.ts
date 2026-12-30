// What moves and turns the particles in every step, by TF2's names. The ones
// that change how a particle looks are in looks.ts. Each entry reads its step
// once and gives back the work for the whole system.

import { num, type Step, vecOf } from "./effect";
import { CONSTRAINTS, type Constraint, FORCES, type Force } from "./forces";
import {
	ageOf,
	type ControlPoint,
	controlPoint,
	type Live,
	lived,
	movePoint,
	type Particle,
	pointOf,
	radians,
	removeAt,
	turned,
	unturned,
} from "./live";
import { LOOKS } from "./looks";
import {
	clamp01,
	isZero,
	keptRandom,
	lengthOf,
	lerp,
	part,
	randomBetween,
	unit,
	type Vec,
	vec,
} from "./math";

/** One step of `dt` seconds for the whole system. */
export type Operator = (live: Live, dt: number) => void;

/** A new Operator; `salt` keeps what two of them draw apart. */
export type OperatorMaker = (step: Step, salt: number) => Operator;

function decay(): Operator {
	return (live) => {
		for (let index = live.particles.length - 1; index >= 0; index -= 1) {
			const particle = live.particles[index];
			if (particle && ageOf(live, particle) >= particle.life) {
				removeAt(live, index);
			}
		}
	};
}

const PASSES = 3;

/** The forces and constraints of a system work through its Movement Basic. */
function movement(step: Step, forces: Force[], limits: Constraint[]): Operator {
	const gravity = vecOf(step, "gravity");
	// TF2 gives the drag for a thirtieth of a second.
	const keep = 1 - Math.max(num(step, "drag"), 0);
	const passes = limits.length > 0 ? num(step, "max constraint passes") : 0;
	return (live, dt) => {
		const kept = Math.max(keep, 0) ** (dt * 30);
		const push = vec();
		for (const particle of live.particles) {
			push.x = gravity.x;
			push.y = gravity.y;
			push.z = gravity.z;
			for (const force of forces) {
				force(particle, live, push);
			}
			const { pos, prev } = particle;
			const { x, y, z } = pos;
			pos.x += (x - prev.x) * kept + push.x * dt * dt;
			pos.y += (y - prev.y) * kept + push.y * dt * dt;
			pos.z += (z - prev.z) * kept + push.z * dt * dt;
			prev.x = x;
			prev.y = y;
			prev.z = z;
			for (let pass = 0; pass < Math.min(passes, PASSES); pass += 1) {
				let moved = false;
				for (const limit of limits) {
					moved = limit(particle, live) || moved;
				}
				if (!moved) {
					break;
				}
			}
		}
	};
}

/** Where a place goes when it is carried along with a point. */
function carried(place: Vec, point: ControlPoint, was: ControlPoint): Vec {
	const from = vec(
		place.x - was.at.x,
		place.y - was.at.y,
		place.z - was.at.z
	);
	const to = turned(point, unturned(was, from));
	return vec(point.at.x + to.x, point.at.y + to.y, point.at.z + to.z);
}

function toward(place: Vec, goal: Vec, share: number): void {
	place.x = lerp(place.x, goal.x, share);
	place.y = lerp(place.y, goal.y, share);
	place.z = lerp(place.z, goal.z, share);
}

/** Carries the particles along with a point: all of the way while they are
 * young, and less from the start to the end of the fade. */
function lock(step: Step, salt: number): Operator {
	const index = num(step, "control_point_number");
	const turns = num(step, "lock rotation") !== 0;
	const reach = num(step, "distance fade range");
	const fades = (name: "end" | "start", id: number, more: number) =>
		randomBetween(
			keptRandom(id, salt + more),
			num(step, `${name}_fadeout_min`),
			num(step, `${name}_fadeout_max`),
			num(step, `${name}_fadeout_exponent`) || 1
		);
	const always = num(step, "start_fadeout_min") >= 1;
	return (live) => {
		const point = pointOf(live, index);
		const { was } = point;
		if (!was) {
			return;
		}
		const move = vec(
			point.at.x - was.at.x,
			point.at.y - was.at.y,
			point.at.z - was.at.z
		);
		if (!turns && isZero(move)) {
			return;
		}
		for (const particle of live.particles) {
			if (particle.fresh) {
				continue;
			}
			const { id, pos, prev } = particle;
			let share = always
				? 1
				: 1 -
					part(lived(live, particle), fades("start", id, 0), fades("end", id, 1));
			if (reach > 0) {
				const away = Math.hypot(
					pos.x - point.at.x,
					pos.y - point.at.y,
					pos.z - point.at.z
				);
				share *= 1 - clamp01(away / reach);
			}
			if (share <= 0) {
				continue;
			}
			for (const place of [pos, prev]) {
				if (turns) {
					toward(place, carried(place, point, was), share);
				} else {
					place.x += move.x * share;
					place.y += move.y * share;
					place.z += move.z * share;
				}
			}
		}
	};
}

/** The speed all particles share, taken over bit by bit. */
function matchSpeeds(step: Step): Operator {
	const turn = num(step, "Direction Matching Strength");
	const pace = num(step, "Speed Matching Strength");
	return (live) => {
		const { particles } = live;
		if (particles.length === 0) {
			return;
		}
		const sum = vec();
		let speeds = 0;
		for (const { pos, prev } of particles) {
			const way = vec(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z);
			const speed = lengthOf(way);
			const out = unit(way);
			sum.x += out.x;
			sum.y += out.y;
			sum.z += out.z;
			speeds += speed;
		}
		const common = unit(sum);
		const usual = speeds / particles.length;
		for (const { pos, prev } of particles) {
			const way = vec(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z);
			const speed = lerp(lengthOf(way), usual, pace);
			const out = unit(way);
			toward(out, common, turn);
			const next = unit(out);
			prev.x = pos.x - next.x * speed;
			prev.y = pos.y - next.y * speed;
			prev.z = pos.z - next.z * speed;
		}
	};
}

function maxVelocity(step: Step): Operator {
	const most = num(step, "Maximum Velocity");
	return (live, dt) => {
		for (const { pos, prev } of live.particles) {
			const way = vec(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z);
			const speed = lengthOf(way) / dt;
			if (speed > most) {
				const less = most / speed;
				prev.x = pos.x - way.x * less;
				prev.y = pos.y - way.y * less;
				prev.z = pos.z - way.z * less;
			}
		}
	};
}

/** Turns a place around an axis through a point (Rodrigues' formula). */
function spinAround(place: Vec, at: Vec, axis: Vec, sin: number, cos: number) {
	const [x, y, z] = [place.x - at.x, place.y - at.y, place.z - at.z];
	const along = (axis.x * x + axis.y * y + axis.z * z) * (1 - cos);
	place.x = at.x + x * cos + (axis.y * z - axis.z * y) * sin + axis.x * along;
	place.y = at.y + y * cos + (axis.z * x - axis.x * z) * sin + axis.y * along;
	place.z = at.z + z * cos + (axis.x * y - axis.y * x) * sin + axis.z * along;
}

function orbit(step: Step): Operator {
	const index = num(step, "Control Point");
	const rate = radians(num(step, "Rotation Rate"));
	const line = unit(vecOf(step, "Rotation Axis"));
	const local = num(step, "Use Local Space") !== 0;
	return (live, dt) => {
		const point = pointOf(live, index);
		const axis = local ? turned(point, line) : line;
		const [sin, cos] = [Math.sin(rate * dt), Math.cos(rate * dt)];
		for (const { pos, prev } of live.particles) {
			spinAround(pos, point.at, axis, sin, cos);
			spinAround(prev, point.at, axis, sin, cos);
		}
	};
}

/** Turns a particle at a speed that ends when `stop` of its life is over. */
function spin(
	names: [rate: string, least: string, stop: string],
	write: (particle: Particle, turn: number) => void
) {
	return (step: Step): Operator => {
		const rate = radians(num(step, names[0]));
		const least = Math.abs(radians(num(step, names[1])));
		const stop = num(step, names[2]);
		return (live, dt) => {
			if (rate === 0) {
				return;
			}
			for (const particle of live.particles) {
				const left = stop > 0 ? 1 - clamp01(lived(live, particle) / stop) : 1;
				const speed = Math.max(Math.abs(rate) * left, least);
				write(particle, Math.sign(rate) * speed * dt);
			}
		};
	};
}

const PLACES = ["First", "Second", "Third", "Fourth"] as const;

function setPoints(step: Step): Operator {
	const from = num(step, "Control Point to offset positions from");
	const places = PLACES.map((name) => ({
		index: num(step, `${name} Control Point Number`),
		place: vecOf(step, `${name} Control Point Location`),
	}));
	return (live) => {
		const base = pointOf(live, from);
		for (const { index, place } of places) {
			const by = turned(base, place);
			movePoint(live, index, {
				...base,
				at: vec(base.at.x + by.x, base.at.y + by.y, base.at.z + by.z),
			});
		}
	};
}

function setChildPoints(step: Step): Operator {
	const first = num(step, "First control point to set");
	const count = num(step, "# of control points to set");
	return (live) => {
		for (const child of live.children) {
			for (let index = 0; index < count; index += 1) {
				const source = live.particles[index];
				if (source) {
					child.pinned.add(first + index);
					movePoint(child, first + index, controlPoint({ ...source.pos }));
				}
			}
		}
	};
}

function setCentre(step: Step): Operator {
	const index = num(step, "Control Point Number to Set");
	return (live) => {
		const count = live.particles.length;
		if (count === 0) {
			return;
		}
		const at = vec();
		for (const { pos } of live.particles) {
			at.x += pos.x / count;
			at.y += pos.y / count;
			at.z += pos.z / count;
		}
		movePoint(live, index, controlPoint(at));
	};
}

const MOVES: Readonly<Record<string, OperatorMaker>> = {
	"Lifespan Decay": decay,
	"Movement Lock to Control Point": lock,
	"Movement Match Particle Velocities": matchSpeeds,
	"Movement Max Velocity": maxVelocity,
	"Movement Rotate Particle Around Axis": orbit,
	"Rotation Basic": () => (live, dt) => {
		for (const particle of live.particles) {
			particle.roll += particle.spin * dt;
		}
	},
	"Rotation Spin Roll": spin(
		["spin_rate_degrees", "spin_rate_min", "spin_stop_time"],
		(particle, turn) => {
			particle.roll += turn;
		}
	),
	"Rotation Spin Yaw": spin(
		["yaw_rate_degrees", "yaw_rate_min", "yaw_stop_time"],
		(particle, turn) => {
			particle.yaw += turn;
		}
	),
	"Set Control Point Positions": setPoints,
	"Set Control Point To Particles' Center": setCentre,
	"Set child control points from particle positions": setChildPoints,
};

const MOVEMENT = "Movement Basic";

/** Every operator the player knows, by TF2's name. */
export const OPERATOR_NAMES: readonly string[] = [
	MOVEMENT,
	...Object.keys(MOVES),
	...Object.keys(LOOKS),
];

/** The operators of a system in the file's order. Throws for a name the
 * player does not know. */
export function operatorsOf(
	steps: readonly Step[],
	forces: readonly Step[],
	constraints: readonly Step[]
): Operator[] {
	const makerOf = <T>(table: Readonly<Record<string, T>>, step: Step): T => {
		const maker = table[step.op];
		if (!maker) {
			throw new Error(`Unknown particle operator: ${step.op}`);
		}
		return maker;
	};
	const pushes = forces.map((step) => makerOf(FORCES, step)(step));
	const limits = constraints.map((step) => makerOf(CONSTRAINTS, step)(step));
	return steps.map((step, index) =>
		step.op === MOVEMENT
			? movement(step, pushes, limits)
			: makerOf({ ...MOVES, ...LOOKS }, step)(step, index * 10)
	);
}
