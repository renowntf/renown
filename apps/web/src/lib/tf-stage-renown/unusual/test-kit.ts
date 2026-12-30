// Small effects made up for the tests: one system, or one with a system
// below it, with only the operators a test is about.

import type { EffectDef, Step, SystemDef } from "./effect";
import { type ControlPoint, controlPoint, type Live } from "./live";
import { type Vec, vec } from "./math";
import { type Play, playEffect, STEP } from "./play";

export function system(parts: Partial<SystemDef> = {}): SystemDef {
	return {
		children: [],
		constraints: [],
		draw: [],
		emitters: [],
		forces: [],
		initializers: [],
		max: 100,
		operators: [],
		...parts,
	};
}

export function effect(...systems: SystemDef[]): EffectDef {
	return { id: 1, name: "made_up", sprites: {}, systems };
}

/** `count` particles at once, at the start. */
export function burst(count: number): Step {
	return { num_to_emit: count, op: "emit_instantaneously" };
}

/** All particles live for `seconds`. */
export function living(seconds: number): Step {
	return {
		lifetime_max: seconds,
		lifetime_min: seconds,
		op: "Lifetime Random",
	};
}

/** The hat at `at`, and where it was a step before. */
export function hatAt(at: Vec, before: Vec = at): ControlPoint {
	return { ...controlPoint(at), was: controlPoint(before) };
}

/** Plays `seconds` with the hat standing still at `at`. */
export function playFor(play: Play, seconds: number, at: Vec = vec()): void {
	for (let step = 0; step < Math.round(seconds / STEP); step += 1) {
		play.step(hatAt(at));
	}
}

/** One system on its own, played for `seconds`. */
export function played(parts: Partial<SystemDef>, seconds: number): Live {
	const play = playEffect(effect(system(parts)), 7);
	playFor(play, seconds);
	return firstOf(play);
}

export function firstOf(play: Play, index = 0): Live {
	const live = play.systems[index];
	if (!live) {
		throw new Error(`No system ${index}`);
	}
	return live;
}
