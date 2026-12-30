// What a new particle is born with, by TF2's names. Each entry reads its
// step once and gives back the work for one particle. The sums are TF2's:
// a particle's speed is the way it made since the step before, so a push
// moves the place it came from.

import { num, type Step, vecOf } from "./effect";
import {
	type Live,
	type Particle,
	pointOf,
	radians,
	setField,
	turned,
} from "./live";
import {
	clamp01,
	isZero,
	lengthOf,
	lerp,
	noise,
	type Rand,
	randomBetween,
	unit,
	type Vec,
	vec,
} from "./math";

/** Sets one new particle up; `dt` is the step it is born in. */
export type Initializer = (particle: Particle, live: Live, dt: number) => void;

/** A random number between `<name>min` and `<name>max`. */
function range(step: Step, min: string, max: string, exponent?: string) {
	const [low, high] = [num(step, min), num(step, max)];
	const power = exponent ? num(step, exponent) || 1 : 1;
	return (rand: Rand) => randomBetween(rand(), low, high, power);
}

/** A random place in the box between two corners. */
function box(step: Step, min: string, max: string) {
	const [low, high] = [vecOf(step, min), vecOf(step, max)];
	const empty = isZero(low) && isZero(high);
	const pick = (rand: Rand): Vec =>
		vec(
			lerp(low.x, high.x, rand()),
			lerp(low.y, high.y, rand()),
			lerp(low.z, high.z, rand())
		);
	return { empty, pick };
}

/** A random place in a ball of radius 1. */
function inBall(rand: Rand): Vec {
	for (let tries = 0; tries < 16; tries += 1) {
		const at = vec(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
		if (lengthOf(at) <= 1) {
			return at;
		}
	}
	return vec();
}

/** Gives a particle more speed, in inches a second. */
function push(particle: Particle, speed: Vec, dt: number): void {
	particle.prev.x -= speed.x * dt;
	particle.prev.y -= speed.y * dt;
	particle.prev.z -= speed.z * dt;
}

function shift(place: Vec, by: Vec): void {
	place.x += by.x;
	place.y += by.y;
	place.z += by.z;
}

function putAt(particle: Particle, at: Vec): void {
	Object.assign(particle.pos, at);
	Object.assign(particle.prev, at);
}

function withinSphere(step: Step): Initializer {
	const index = num(step, "control_point_number");
	const spread = vecOf(step, "distance_bias");
	const oneSide = vecOf(step, "distance_bias_absolute_value");
	const local = num(step, "bias in local system") !== 0;
	const [near, far] = [num(step, "distance_min"), num(step, "distance_max")];
	const speed = range(
		step,
		"speed_min",
		"speed_max",
		"speed_random_exponent"
	);
	const drift = box(
		step,
		"speed_in_local_coordinate_system_min",
		"speed_in_local_coordinate_system_max"
	);
	const sided = (value: number, side: number) =>
		side === 0 ? value : Math.abs(value) * Math.sign(side);
	return (particle, live, dt) => {
		const point = pointOf(live, index);
		const ball = inBall(live.rand);
		let way = vec(
			sided(ball.x, oneSide.x) * spread.x,
			sided(ball.y, oneSide.y) * spread.y,
			sided(ball.z, oneSide.z) * spread.z
		);
		if (local) {
			way = turned(point, way);
		}
		const reach = lerp(near, far, clamp01(lengthOf(ball)));
		const out = unit(way);
		putAt(
			particle,
			vec(
				point.at.x + out.x * reach,
				point.at.y + out.y * reach,
				point.at.z + out.z * reach
			)
		);
		const fast = speed(live.rand);
		push(particle, vec(out.x * fast, out.y * fast, out.z * fast), dt);
		if (!drift.empty) {
			push(particle, turned(point, drift.pick(live.rand)), dt);
		}
	};
}

function withinBox(step: Step): Initializer {
	const index = num(step, "control point number");
	const place = box(step, "min", "max");
	return (particle, live) => {
		const at = place.pick(live.rand);
		shift(at, pointOf(live, index).at);
		putAt(particle, at);
	};
}

function offset(step: Step): Initializer {
	const index = num(step, "control_point_number");
	const local = num(step, "offset in local space 0/1") !== 0;
	const byRadius = num(step, "offset proportional to radius 0/1") !== 0;
	const place = box(step, "offset min", "offset max");
	return (particle, live) => {
		let by = place.pick(live.rand);
		if (byRadius) {
			by = vec(
				by.x * particle.radius,
				by.y * particle.radius,
				by.z * particle.radius
			);
		}
		if (local) {
			by = turned(pointOf(live, index), by);
		}
		shift(particle.pos, by);
		shift(particle.prev, by);
	};
}

function alongPath(step: Step): Initializer {
	const from = num(step, "start control point number");
	const to = num(step, "end control point number");
	const wide = num(step, "maximum distance");
	return (particle, live) => {
		const [start, end] = [pointOf(live, from).at, pointOf(live, to).at];
		const way = live.rand();
		const aside = inBall(live.rand);
		putAt(
			particle,
			vec(
				lerp(start.x, end.x, way) + aside.x * wide,
				lerp(start.y, end.y, way) + aside.y * wide,
				lerp(start.z, end.z, way) + aside.z * wide
			)
		);
	};
}

function fromParent(step: Step): Initializer {
	const random = num(step, "Random Parent Particle Distribution") !== 0;
	const share = num(step, "Inherited Velocity Scale");
	return (particle, live) => {
		const above = live.parent?.particles ?? [];
		const pick = random
			? Math.floor(live.rand() * above.length)
			: particle.id % Math.max(above.length, 1);
		const source = above[pick];
		if (!source) {
			// Nothing to come from: it dies in the step it was born in.
			particle.life = 0;
			particle.alpha = 0;
			return;
		}
		putAt(particle, source.pos);
		particle.prev.x -= (source.pos.x - source.prev.x) * share;
		particle.prev.y -= (source.pos.y - source.prev.y) * share;
		particle.prev.z -= (source.pos.z - source.prev.z) * share;
	};
}

function velocityRandom(step: Step): Initializer {
	const index = num(step, "control_point_number");
	const speed = range(step, "random_speed_min", "random_speed_max");
	const drift = box(
		step,
		"speed_in_local_coordinate_system_min",
		"speed_in_local_coordinate_system_max"
	);
	return (particle, live, dt) => {
		const way = unit(inBall(live.rand));
		const fast = speed(live.rand);
		push(particle, vec(way.x * fast, way.y * fast, way.z * fast), dt);
		if (!drift.empty) {
			push(particle, turned(pointOf(live, index), drift.pick(live.rand)), dt);
		}
	};
}

function velocityNoise(step: Step): Initializer {
	const index = num(step, "Control Point Number");
	const inSpace = num(step, "Spatial Noise Coordinate Scale");
	const inTime = num(step, "Time Noise Coordinate Scale");
	const later = num(step, "Time Coordinate Offset");
	const local = num(step, "Apply Velocity in Local Space (0/1)") !== 0;
	const [low, high] = [
		vecOf(step, "output minimum"),
		vecOf(step, "output maximum"),
	];
	return (particle, live, dt) => {
		const { x, y, z } = particle.pos;
		const clock = live.time * inTime + later;
		const wave = (row: number) =>
			noise(
				x * inSpace + clock + row * 31.7,
				y * inSpace + clock + row * 17.3,
				z * inSpace + clock
			);
		const speed = vec(
			lerp(low.x, high.x, wave(0)),
			lerp(low.y, high.y, wave(1)),
			lerp(low.z, high.z, wave(2))
		);
		push(
			particle,
			local ? turned(pointOf(live, index), speed) : speed,
			dt
		);
	};
}

function noiseToField(step: Step): Initializer {
	const field = num(step, "output field");
	const inSpace = num(step, "spatial noise coordinate scale");
	const inTime = num(step, "time noise coordinate scale");
	const [low, high] = [
		num(step, "output minimum"),
		num(step, "output maximum"),
	];
	return (particle, live) => {
		const { x, y, z } = particle.pos;
		const clock = live.time * inTime;
		const wave = noise(
			x * inSpace + clock,
			y * inSpace + clock,
			z * inSpace + clock
		);
		setField(particle, field, () => lerp(low, high, wave));
	};
}

function colorRandom(step: Step): Initializer {
	const [one, two] = [vecOf(step, "color1"), vecOf(step, "color2")];
	return (particle, live) => {
		const mix = live.rand();
		particle.red = lerp(one.x, two.x, mix) / 255;
		particle.green = lerp(one.y, two.y, mix) / 255;
		particle.blue = lerp(one.z, two.z, mix) / 255;
	};
}

function rotationSpeed(step: Step): Initializer {
	const extra = range(
		step,
		"rotation_speed_random_min",
		"rotation_speed_random_max",
		"rotation_speed_random_exponent"
	);
	const always = num(step, "rotation_speed_constant");
	const flips = num(step, "randomly_flip_direction") !== 0;
	return (particle, live) => {
		const turn = radians(always + extra(live.rand));
		particle.spin = flips && live.rand() < 0.5 ? -turn : turn;
	};
}

/** An angle the particle starts with, in degrees in the file. */
function angle(
	step: Step,
	name: "rotation" | "yaw",
	write: (particle: Particle, value: number) => void
): Initializer {
	const extra = range(
		step,
		`${name}_offset_min`,
		`${name}_offset_max`,
		`${name}_random_exponent`
	);
	const always = num(step, `${name}_initial`);
	const flips = num(step, "randomly_flip_direction") !== 0;
	return (particle, live) => {
		const turn = radians(always + extra(live.rand));
		write(particle, flips && live.rand() < 0.5 ? -turn : turn);
	};
}

/** One random number written to the particle. */
function simple(
	names: [min: string, max: string, exponent: string],
	write: (particle: Particle, value: number) => void
) {
	return (step: Step): Initializer => {
		const pick = range(step, ...names);
		return (particle, live) => write(particle, pick(live.rand));
	};
}

export const INITIALIZERS: Readonly<
	Record<string, (step: Step) => Initializer>
> = {
	"Alpha Random": simple(
		["alpha_min", "alpha_max", "alpha_random_exponent"],
		(particle, value) => {
			particle.alpha = clamp01(value / 255);
		}
	),
	"Color Random": colorRandom,
	"Lifetime Random": simple(
		["lifetime_min", "lifetime_max", "lifetime_random_exponent"],
		(particle, value) => {
			particle.life = value;
		}
	),
	"lifetime from sequence": (step) => {
		const speed = num(step, "Frames Per Second") || 30;
		return (particle, live) => {
			particle.life = live.frames(particle.sequence) / speed;
		};
	},
	"Position Along Path Random": alongPath,
	"Position From Parent Particles": fromParent,
	"Position Modify Offset Random": offset,
	"Position Within Box Random": withinBox,
	"Position Within Sphere Random": withinSphere,
	"Radius Random": simple(
		["radius_min", "radius_max", "radius_random_exponent"],
		(particle, value) => {
			particle.radius = value;
		}
	),
	"Remap Noise to Scalar": noiseToField,
	"Rotation Random": (step) =>
		angle(step, "rotation", (particle, value) => {
			particle.roll = value;
		}),
	"Rotation Speed Random": rotationSpeed,
	"Rotation Yaw Flip Random": (step) => {
		const share = num(step, "Flip Percentage");
		return (particle, live) => {
			if (live.rand() <= share) {
				particle.yaw += Math.PI;
			}
		};
	},
	"Rotation Yaw Random": (step) =>
		angle(step, "yaw", (particle, value) => {
			particle.yaw = value;
		}),
	"Sequence Random": (step) => {
		const [low, high] = [num(step, "sequence_min"), num(step, "sequence_max")];
		return (particle, live) => {
			particle.sequence =
				low + Math.floor(live.rand() * (Math.max(high - low, 0) + 1));
		};
	},
	"Trail Length Random": simple(
		["length_min", "length_max", "length_random_exponent"],
		(particle, value) => {
			particle.trail = value;
		}
	),
	"Velocity Noise": velocityNoise,
	"Velocity Random": velocityRandom,
};
