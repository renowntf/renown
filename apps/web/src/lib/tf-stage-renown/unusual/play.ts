// Plays an Unusual effect: every system of the file brings in its particles,
// moves them and hands its control points to the systems below it, in steps
// of a fixed length as TF2 does. Nothing here draws (draw.ts does) or knows
// three.js, so the tests can run it alone.

import type { EffectDef, Step, SystemDef } from "./effect";
import { EMITTERS, type Emitter } from "./forces";
import { INITIALIZERS, type Initializer } from "./initializers";
import {
	type ControlPoint,
	type Live,
	type Particle,
	radians,
} from "./live";
import { type Rand, seededRand, vec } from "./math";
import { type Operator, operatorsOf } from "./operators";

/** One step, in seconds. */
export const STEP = 1 / 60;

/** A system with its work laid out. */
interface Running {
	children: Running[];
	emitters: Emitter[];
	initial: number;
	initializers: Initializer[];
	live: Live;
	nextId: number;
	operators: Operator[];
}

export interface Play {
	/** The systems in the order they are drawn, the first one first. */
	readonly systems: readonly Live[];
	/** Goes one STEP on, with the hat at `point`. */
	step: (point: ControlPoint) => void;
}

function made<T>(
	table: Readonly<Record<string, (step: Step) => T>>,
	steps: readonly Step[]
): T[] {
	return steps.map((step) => {
		const maker = table[step.op];
		if (!maker) {
			throw new Error(`Unknown particle operator: ${step.op}`);
		}
		return maker(step);
	});
}

/** Frames of each sequence of the system's first sprite. */
function framesOf(effect: EffectDef, { draw }: SystemDef) {
	const sheet = effect.sprites[draw[0]?.sprite ?? ""] ?? {};
	return (sequence: number) =>
		(sheet[sequence] ?? sheet[0])?.frames.length ?? 1;
}

const WHITE = [255, 255, 255, 255];

function birth(running: Running): Particle {
	const { def, points, time } = running.live;
	const [red = 255, green = 255, blue = 255, alpha = 255] =
		def.color ?? WHITE;
	const at = points.get(0)?.at ?? vec();
	const id = running.nextId;
	running.nextId += 1;
	return {
		alpha: alpha / 255,
		blue: blue / 255,
		born: time,
		fresh: true,
		green: green / 255,
		id,
		life: 1,
		pos: { ...at },
		prev: { ...at },
		radius: def.radius ?? 0,
		red: red / 255,
		roll: radians(def.rotation ?? 0),
		sequence: def.sequence ?? 0,
		spin: radians(def.spin ?? 0),
		start: {
			alpha: 1,
			blue: 1,
			green: 1,
			life: 1,
			radius: 1,
			red: 1,
			trail: 1,
		},
		trail: 0.1,
		yaw: 0,
	};
}

function emit(running: Running, count: number): void {
	const { initializers, live } = running;
	const room = live.def.max - live.particles.length;
	for (let left = Math.min(count, room); left > 0; left -= 1) {
		const particle = birth(running);
		for (const initialize of initializers) {
			initialize(particle, live, STEP);
		}
		const { alpha, blue, green, life, radius, red, trail } = particle;
		particle.start = { alpha, blue, green, life, radius, red, trail };
		live.particles.push(particle);
	}
}

/** One step of a system, and then of the systems below it. */
function advance(running: Running): void {
	const { children, emitters, live, operators } = running;
	live.time += STEP;
	for (const particle of live.particles) {
		particle.fresh = false;
	}
	// Negative while a system waits for its delay.
	if (live.time > 0) {
		emit(running, running.initial);
		running.initial = 0;
		for (const emitter of emitters) {
			emit(running, emitter(live.time, STEP));
		}
		for (const operate of operators) {
			operate(live, STEP);
		}
	}
	for (const child of children) {
		for (const [index, point] of live.points) {
			if (!child.live.pinned.has(index)) {
				child.live.points.set(index, point);
			}
		}
		advance(child);
	}
}

/**
 * An effect ready to play; `seed` picks its random numbers. Throws when the
 * file asks for something the player does not know, so a hat never shows an
 * effect that is only half there.
 */
export function playEffect(effect: EffectDef, seed: number): Play {
	const rand: Rand = seededRand(seed);
	const systems: Live[] = [];

	const start = (index: number, delay: number, parent: Live | null) => {
		const def = effect.systems[index];
		if (!def) {
			throw new Error(`Effect ${effect.id} has no system ${index}`);
		}
		const live: Live = {
			children: [],
			def,
			frames: framesOf(effect, def),
			own: new Map(),
			parent,
			particles: [],
			pinned: new Set(),
			points: new Map(),
			rand,
			time: -delay,
		};
		systems.push(live);
		const running: Running = {
			children: [],
			emitters: made(EMITTERS, def.emitters),
			initial: def.initial ?? 0,
			initializers: made(INITIALIZERS, def.initializers),
			live,
			nextId: 0,
			operators: operatorsOf(def.operators, def.forces, def.constraints),
		};
		for (const child of def.children) {
			const below = start(child.system, child.delay, live);
			live.children.push(below.live);
			running.children.push(below);
		}
		return running;
	};

	const root = start(0, 0, null);
	return {
		step(point) {
			root.live.points.set(0, point);
			advance(root);
		},
		systems,
	};
}
