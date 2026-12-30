// An Unusual effect as tools/tf-unusuals.py writes it from TF2's own particle
// files: systems of particles, each with TF2's operators by their own names
// and numbers. A number that is not there is zero.

import { fetchJsonOnce } from "../../tf-stage/assets";
import { TF_ASSET_URL } from "../catalog";
import { type Vec, vec } from "./math";

/** One operator of a system: its TF2 name and its TF2 parameters. */
export interface Step {
	readonly op: string;
	readonly [parameter: string]: number | string | readonly number[];
}

/** How a system draws its particles. */
export interface Draw {
	/** How it lies on the picture: over it, added to it, added to it without
	 * its alpha, or over it with its own light on top. */
	blend: "add" | "alpha" | "glow" | "light";
	/** Trails: seconds until a trail has its full length. */
	fade?: number;
	/** The animation plays once in a particle's life. */
	fit?: number;
	/** Lies flat on the ground. */
	flat?: number;
	/** `rate` is in frames a second. */
	fps?: number;
	/** Frames change at once, with no blend between two of them. */
	jump?: number;
	kind: "sprite" | "trail";
	/** Trails: the longest and the shortest, in inches. */
	max?: number;
	min?: number;
	/** The particle's own colour is not used. */
	plain?: number;
	/** Brighter than the texture by this much. */
	power?: number;
	/** The speed of the animation. */
	rate?: number;
	/** A glow's own light. */
	self?: number;
	sprite: string;
	/** Inches nearer to the camera than the particle is. */
	toward?: number;
	/** Turns to the camera around the upright axis only. */
	upright?: number;
}

export interface SystemDef {
	children: readonly { delay: number; system: number }[];
	color?: readonly number[];
	constraints: readonly Step[];
	draw: readonly Draw[];
	emitters: readonly Step[];
	forces: readonly Step[];
	initial?: number;
	initializers: readonly Step[];
	max: number;
	operators: readonly Step[];
	radius?: number;
	rotation?: number;
	sequence?: number;
	spin?: number;
}

/** One animation of a sprite sheet: each frame's time and its place on the
 * texture (left, top, right, bottom, from 0 to 1). */
export interface Sequence {
	frames: readonly (readonly number[])[];
	/** Stops at its last frame. */
	once?: number;
}

/** A texture's animations by number; empty for a plain picture. */
export type Sheet = Readonly<Record<string, Sequence>>;

export interface EffectDef {
	id: number;
	name: string;
	sprites: Readonly<Record<string, Sheet>>;
	systems: readonly SystemDef[];
}

/** A step's number; zero when the file leaves it out. */
export function num(step: Step, name: string): number {
	const value = step[name];
	return typeof value === "number" ? value : 0;
}

/** A step's three numbers. */
export function vecOf(step: Step, name: string): Vec {
	const value = step[name];
	if (!Array.isArray(value)) {
		return vec();
	}
	const [x = 0, y = 0, z = 0] = value as number[];
	return vec(x, y, z);
}

const FOLDER = `${TF_ASSET_URL}/unusuals`;

export function spriteUrl(sprite: string): string {
	return `${FOLDER}/sprites/${sprite}.webp`;
}

/**
 * The effect of a number, or null for one the site cannot play: the list of
 * ready effects does not have it, or its file did not load. The hat then
 * shows no effect, never another one.
 */
export async function loadEffect(id: number): Promise<EffectDef | null> {
	try {
		const { ready } = await fetchJsonOnce<{ ready: number[] }>(
			`${FOLDER}/index.json`
		);
		return ready.includes(id)
			? await fetchJsonOnce<EffectDef>(`${FOLDER}/${id}.json`)
			: null;
	} catch {
		return null;
	}
}
