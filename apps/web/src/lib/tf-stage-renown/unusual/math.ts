// The small sums TF2's particle operators are made of.

/** A place or a direction, in TF2's inches with z up. */
export interface Vec {
	x: number;
	y: number;
	z: number;
}

export function vec(x = 0, y = 0, z = 0): Vec {
	return { x, y, z };
}

export function lengthOf({ x, y, z }: Vec): number {
	return Math.hypot(x, y, z);
}

export function isZero({ x, y, z }: Vec): boolean {
	return x === 0 && y === 0 && z === 0;
}

/** `vector` at length 1; one with no length stays as it is. */
export function unit(vector: Vec): Vec {
	const length = lengthOf(vector) || 1;
	return vec(vector.x / length, vector.y / length, vector.z / length);
}

/** Numbers from 0 up to 1, the same row for the same seed. */
export type Rand = () => number;

const RAND_STEP = 16_807;
const RAND_ROUND = 2_147_483_647;

export function seededRand(seed: number): Rand {
	let state = (Math.abs(Math.floor(seed)) % (RAND_ROUND - 1)) + 1;
	return () => {
		state = (state * RAND_STEP) % RAND_ROUND;
		return (state - 1) / (RAND_ROUND - 1);
	};
}

/** A number from 0 to 1 that a particle keeps: the same for the same
 * particle and the same operator. */
export function keptRandom(id: number, salt: number): number {
	const wave = Math.sin(id * 12.9898 + salt * 78.233) * 43_758.5453;
	return wave - Math.floor(wave);
}

export function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}

export function clamp01(value: number): number {
	return clamp(value, 0, 1);
}

export function lerp(from: number, to: number, part: number): number {
	return from + (to - from) * part;
}

/** How far `value` is on the way from `from` to `to`, 0 to 1. */
export function part(value: number, from: number, to: number): number {
	if (from === to) {
		return value >= to ? 1 : 0;
	}
	return clamp01((value - from) / (to - from));
}

/** TF2's random with an exponent: a high one keeps close to the minimum. */
export function randomBetween(
	random: number,
	min: number,
	max: number,
	exponent: number
): number {
	return lerp(min, max, exponent === 1 ? random : random ** exponent);
}

/** Slow at both ends. */
export function spline(t: number): number {
	return t * t * (3 - 2 * t);
}

/** TF2's bias: 0.5 is straight, less starts slow, more starts fast. */
export function bias(t: number, amount: number): number {
	if (amount <= 0 || amount === 0.5) {
		return t;
	}
	return t / ((1 / amount - 2) * (1 - t) + 1);
}

/** The curve of the operators that have a bias and an ease switch. */
export function curve(t: number, amount: number, ease: boolean): number {
	return ease ? spline(t) : bias(t, amount);
}

function lattice(x: number, y: number, z: number): number {
	return keptRandom(x + y * 57 + z * 113, 7);
}

/** Smooth noise from 0 to 1. */
export function noise(x: number, y: number, z: number): number {
	const [left, back, low] = [Math.floor(x), Math.floor(y), Math.floor(z)];
	const [u, v, w] = [spline(x - left), spline(y - back), spline(z - low)];
	const edge = (dy: number, dz: number) =>
		lerp(
			lattice(left, back + dy, low + dz),
			lattice(left + 1, back + dy, low + dz),
			u
		);
	return lerp(
		lerp(edge(0, 0), edge(1, 0), v),
		lerp(edge(0, 1), edge(1, 1), v),
		w
	);
}
