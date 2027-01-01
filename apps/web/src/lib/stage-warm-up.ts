// Readies a model for its stage before it joins the scene. Drawn cold, its
// first frame waits for every shader to finish and every texture to upload in
// one go, and on a phone the page answers no tap for that long. Here the
// device compiles the shaders on its own while the page goes on, and what is
// left is done in short turns with a frame between them.

import type * as Three from "three";

import { markDrawing } from "./gpu-queue";

/** The work done in one turn before the page gets a frame, in ms. */
const TURN_MS = 8;
/** The longest wait for the device to finish the shaders by itself. */
export const SHADERS_MS = 8000;
/** A hidden page gets no frames: its turns come by this timer. */
const HIDDEN_MS = 250;

/** The page's clock, and a wait until it has drawn a frame. */
export interface PageTurns {
	next: () => Promise<void>;
	now: () => number;
}

export const pageTurns: PageTurns = {
	next: () =>
		new Promise((resolve) => {
			// After the frame is drawn, so a waiting tap goes first.
			requestAnimationFrame(() => setTimeout(resolve, 0));
			setTimeout(resolve, HIDDEN_MS);
		}),
	now: () => performance.now(),
};

/** A shader program of three.js. `isReady` asks without waiting where the
 * browser can tell; three's types leave it out. */
interface Program {
	getUniforms: () => unknown;
	isReady?: () => boolean;
}

/** The parts of the renderer the warm-up works with. */
export type WarmRenderer = Pick<
	Three.WebGLRenderer,
	"compile" | "getContext" | "initTexture"
> & { info: { programs: Program[] | null } };

/** The programs whose first use is behind them. */
const finished = new WeakSet<Program>();

function unfinished(renderer: WarmRenderer): Program[] {
	return (renderer.info.programs ?? []).filter(
		(program) => !finished.has(program)
	);
}

/** The textures the shown meshes under the roots wear. */
function texturesOf(roots: readonly Three.Object3D[]): Set<Three.Texture> {
	const textures = new Set<Three.Texture>();
	for (const root of roots) {
		root.traverse((child) => {
			const mesh = child as Three.Mesh;
			if (!(mesh.isMesh && mesh.visible)) {
				return;
			}
			for (const material of [mesh.material].flat()) {
				for (const value of Object.values(material)) {
					if ((value as Three.Texture | null)?.isTexture) {
						textures.add(value as Three.Texture);
					}
				}
			}
		});
	}
	return textures;
}

export interface WarmUp {
	camera: Three.Camera;
	renderer: WarmRenderer;
	/** The models about to join the scene. */
	roots: readonly Three.Object3D[];
	/** The scene they join, its lights and reflection already in. */
	scene: Three.Scene;
	/** True once nobody waits for these models: the warm-up stops. */
	stale: () => boolean;
	turns?: PageTurns;
}

/** The work, in steps that can each have a turn of their own. */
function* steps({
	camera,
	renderer,
	roots,
	scene,
}: WarmUp): Generator<() => void> {
	for (const texture of texturesOf(roots)) {
		yield () => renderer.initTexture(texture);
	}
	for (const root of roots) {
		yield () => renderer.compile(root, camera, scene);
	}
}

/** The first use of each program, where three.js waits for the device. The
 * list is read again at every step: a model that left took its own along. */
function* firstUses(renderer: WarmRenderer): Generator<() => void> {
	while (unfinished(renderer).length > 0) {
		yield () => {
			const [program] = unfinished(renderer);
			if (program) {
				finished.add(program);
				program.getUniforms();
			}
		};
	}
}

/** Does the work in turns of TURN_MS. False once the models are stale. */
async function inTurns(
	work: Iterable<() => void>,
	stale: () => boolean,
	turns: PageTurns
): Promise<boolean> {
	let from = turns.now();
	for (const step of work) {
		if (turns.now() - from >= TURN_MS) {
			// biome-ignore lint/performance/noAwaitInLoops: the pause is the point
			await turns.next();
			if (stale()) {
				return false;
			}
			from = turns.now();
		}
		step();
	}
	return true;
}

/** Asks whether the device has done all it was given. Not every browser can
 * tell when a shader is ready, and a question it has to answer at once waits
 * for all that was asked before it. */
function caughtUp(renderer: WarmRenderer): () => boolean {
	const gl = renderer.getContext();
	const finished = "fenceSync" in gl ? markDrawing(gl) : () => true;
	let done = false;
	return () => {
		done ||= finished();
		return done;
	};
}

/** Waits, a frame at a time, until the device has compiled every shader. */
async function shadersReady(
	renderer: WarmRenderer,
	stale: () => boolean,
	turns: PageTurns
): Promise<boolean> {
	const until = turns.now() + SHADERS_MS;
	const done = caughtUp(renderer);
	do {
		// biome-ignore lint/performance/noAwaitInLoops: the pause is the point
		await turns.next();
		if (stale()) {
			return false;
		}
	} while (
		turns.now() < until &&
		(!done() ||
			unfinished(renderer).some((program) => program.isReady?.() === false))
	);
	return true;
}

/** Waits for the shaders asked for so far without holding the page up, and
 * has each used once. False once nobody waits for them. */
export async function warmShaders(
	renderer: WarmRenderer,
	stale: () => boolean,
	turns: PageTurns = pageTurns
): Promise<boolean> {
	return (
		(await shadersReady(renderer, stale, turns)) &&
		(await inTurns(firstUses(renderer), stale, turns))
	);
}

/**
 * Compiles the models' shaders and uploads their textures without holding the
 * page up. It never fails: what it could not ready, the first frame does, as
 * it would have anyway. Ask again whether the models are still wanted after it.
 */
export async function warmUp(what: WarmUp): Promise<void> {
	const { renderer, roots, stale, turns = pageTurns } = what;
	if (roots.length === 0) {
		return;
	}
	try {
		// Building the models took this turn already.
		await turns.next();
		const wanted =
			!stale() &&
			(await inTurns(steps(what), stale, turns)) &&
			(await warmShaders(renderer, stale, turns));
		if (wanted) {
			await turns.next();
		}
	} catch {
		// A lost context or a freed program: the stage draws as it can.
	}
}
