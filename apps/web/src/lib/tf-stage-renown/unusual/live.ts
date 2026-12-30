// What an effect is made of while it plays: particles, the control points
// they hang on, and the system that owns both.

import type { SystemDef } from "./effect";
import { type Rand, type Vec, vec } from "./math";

export interface Particle {
	/** From 0 to 1. */
	alpha: number;
	blue: number;
	/** The system's time when it was born. */
	born: number;
	/** Born in this step: a lock does not move it yet. */
	fresh: boolean;
	green: number;
	/** Counts up through the system, for what a particle keeps. */
	id: number;
	/** Seconds it lives. */
	life: number;
	/** Where it is, and where it was a step ago: the difference is its speed,
	 * as in TF2. */
	pos: Vec;
	prev: Vec;
	radius: number;
	red: number;
	/** Radians. */
	roll: number;
	sequence: number;
	/** Radians a second. */
	spin: number;
	/** What it was born with, for the operators that scale it. */
	start: {
		alpha: number;
		blue: number;
		green: number;
		life: number;
		radius: number;
		red: number;
		trail: number;
	};
	/** A trail's length for its speed. */
	trail: number;
	/** Radians. */
	yaw: number;
}

/** A place with three directions, and where both were a step ago. */
export interface ControlPoint {
	at: Vec;
	forward: Vec;
	left: Vec;
	up: Vec;
	was: ControlPoint | null;
}

export function controlPoint(at: Vec = vec()): ControlPoint {
	return {
		at,
		forward: vec(1, 0, 0),
		left: vec(0, 1, 0),
		up: vec(0, 0, 1),
		was: null,
	};
}

/** A direction in the point's own axes, as one in the world. */
export function turned(point: ControlPoint, { x, y, z }: Vec): Vec {
	const { forward, left, up } = point;
	return vec(
		forward.x * x + left.x * y + up.x * z,
		forward.y * x + left.y * y + up.y * z,
		forward.z * x + left.z * y + up.z * z
	);
}

/** A direction in the world, in the point's own axes. */
export function unturned(point: ControlPoint, { x, y, z }: Vec): Vec {
	const along = (axis: Vec) => axis.x * x + axis.y * y + axis.z * z;
	return vec(along(point.forward), along(point.left), along(point.up));
}

/** One system of an effect while it plays. */
export interface Live {
	children: Live[];
	readonly def: SystemDef;
	/** Frames of the system's first sprite, for a life as long as they are. */
	frames: (sequence: number) => number;
	/** The points an operator of this system or its parent puts somewhere. */
	readonly own: Map<number, ControlPoint>;
	readonly parent: Live | null;
	readonly particles: Particle[];
	/** Points a parent put here for this system alone: the parent's own
	 * points of those numbers do not replace them. */
	readonly pinned: Set<number>;
	readonly points: Map<number, ControlPoint>;
	readonly rand: Rand;
	time: number;
}

const NOWHERE = controlPoint();

/** A control point; one that nobody set is the hat itself. */
export function pointOf(live: Live, index: number): ControlPoint {
	return live.points.get(index) ?? live.points.get(0) ?? NOWHERE;
}

/** Puts one of the system's own points somewhere, and notes where it was. */
export function movePoint(live: Live, index: number, next: ControlPoint): void {
	const before = live.own.get(index);
	next.was = before ? { ...before, was: null } : null;
	live.own.set(index, next);
	live.points.set(index, next);
}

export function ageOf(live: Live, particle: Particle): number {
	return live.time - particle.born;
}

/** How much of its life is over: 0 at birth, 1 at the end. */
export function lived(live: Live, particle: Particle): number {
	return particle.life > 0 ? ageOf(live, particle) / particle.life : 1;
}

/** Takes a particle out of the system; the last one takes its place. */
export function removeAt(live: Live, index: number): void {
	const last = live.particles.pop();
	if (last && index < live.particles.length) {
		live.particles[index] = last;
	}
}

const DEGREES = Math.PI / 180;

export function radians(degrees: number): number {
	return degrees * DEGREES;
}

/** Writes one of the particle's numbers, by TF2's number of the field.
 * Angles are in degrees in TF2's files. */
export function setField(
	particle: Particle,
	field: number,
	change: (now: number) => number
): void {
	if (field === 1) {
		particle.life = change(particle.life);
	} else if (field === 3) {
		particle.radius = change(particle.radius);
	} else if (field === 4) {
		particle.roll = radians(change(particle.roll / DEGREES));
	} else if (field === 5) {
		particle.spin = radians(change(particle.spin / DEGREES));
	} else if (field === 7) {
		particle.alpha = Math.min(Math.max(change(particle.alpha), 0), 1);
	} else if (field === 10) {
		particle.trail = change(particle.trail);
	}
}
