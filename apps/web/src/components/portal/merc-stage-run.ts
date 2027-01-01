// One run of MercStage's 3D stage on its canvas, from start to cleanup: no
// WebGL means the painted art; otherwise the scene is built
// (merc-stage-scene.ts) and the stage is ready once it draws.
//
// The browser can take a WebGL context back at any time: too many contexts
// on the page (Chrome keeps about 16 and drops the oldest), a GPU reset, a
// driver update, software GL giving up. three.js then draws nothing, and a
// stage that stayed "ready" would hide the painted art behind a blank box.
// So a lost context fails the stage (the painted art shows, nothing is worn)
// and the scene is freed. When the browser gives the context back, the
// stage is built again on a new canvas, once per stage (STAGE_REBUILDS): a
// page that has run out of contexts would otherwise lose and rebuild it for
// ever, and the painted art is a fine answer there.
// A stage that goes away hands its context back (releaseContext) as soon as
// the graphics card is done with it, so the page never waits for the card:
// three.js's dispose keeps it until garbage collection, and a page that
// opens robot file after robot file would otherwise pile up dead contexts
// until the browser drops the oldest, which can be a stage still on screen.
// A model file that never downloaded, after its tries (lib/model-load),
// fails the stage too, and says so (onRetryable): the painted art stays and
// MercStage offers a "Load 3D" button that builds the stage again.
// No markup here (merc-stage-run.test.ts).

import { letContextGo } from "@/lib/gpu-queue";
import { isModelLoadError } from "@/lib/model-load";

import type { Stage, StageOptions } from "./merc-stage-scene";

export type StageState = "loading" | "ready" | "failed";

export const CONTEXT_LOST = "webglcontextlost";
export const CONTEXT_RESTORED = "webglcontextrestored";

/** How many times one stage is built again after its context comes back. */
export const STAGE_REBUILDS = 1;

export interface StageRun {
	canvas: HTMLCanvasElement;
	/** Builds the scene (createStage). */
	create: (canvas: HTMLCanvasElement, options: StageOptions) => Promise<Stage>;
	hasWebGL: () => boolean;
	/** Asked to build the stage again on a new canvas. */
	onRebuild: () => void;
	/** Told when the stage failed because a model file did not download:
	 * building it again may work (the "Load 3D" button). */
	onRetryable: () => void;
	/** The stage while it runs, null once it is gone (for the spin click). */
	onStage: (stage: Stage | null) => void;
	onState: (state: StageState) => void;
	/** Which item models went on; none when the painted art stands in. */
	onWear: (worn: ReadonlySet<string>) => void;
	/** The scene's options, less the listeners this run gives it. */
	options: Omit<StageOptions, "onFail" | "onReady" | "onWear">;
	/** Rebuilds left for this stage, shared by its runs. */
	rebuilds: { left: number };
	/** Hands the canvas's context back to the browser (releaseContext). */
	release: (canvas: HTMLCanvasElement) => void;
}

/** Hands a canvas's WebGL context back to the browser (lib/gpu-queue). */
export function releaseContext(canvas: HTMLCanvasElement): void {
	const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
	if (gl) {
		letContextGo(gl);
	}
}

/** Starts the stage; the answer stops it (React's effect cleanup). */
export function runMercStage(run: StageRun): () => void {
	const { canvas } = run;
	let stopped = false;
	let lost = false;
	let stage: Stage | null = null;
	const live = () => !(stopped || lost);
	const free = () => {
		if (!stage) {
			return;
		}
		stage.dispose();
		stage = null;
		run.onStage(null);
		// A lost context is the browser's already.
		if (!lost) {
			run.release(canvas);
		}
	};
	// The painted art stands in: nothing went on. A model that did not
	// download can be asked for again.
	const fail = (error?: unknown) => {
		run.onState("failed");
		run.onWear(new Set());
		if (isModelLoadError(error)) {
			run.onRetryable();
		}
	};

	const onLost = (event: Event) => {
		// Asks the browser to give the context back when it can.
		event.preventDefault();
		if (!live()) {
			return;
		}
		lost = true;
		free();
		fail();
	};
	const onRestored = () => {
		if (stopped || !lost || run.rebuilds.left <= 0) {
			return;
		}
		run.rebuilds.left -= 1;
		run.onRebuild();
	};
	canvas.addEventListener(CONTEXT_LOST, onLost);
	canvas.addEventListener(CONTEXT_RESTORED, onRestored);

	if (run.hasWebGL()) {
		run.onState("loading");
		run
			.create(canvas, {
				...run.options,
				onFail: (error) => live() && fail(error),
				onReady: () => live() && run.onState("ready"),
				onWear: (worn) => live() && run.onWear(worn),
			})
			.then((made) => {
				if (live()) {
					stage = made;
					run.onStage(made);
				} else {
					// Stopped while it was being built: its context goes back
					// too, unless the canvas is still in use (React's strict mode).
					made.dispose();
					if (!(lost || canvas.isConnected)) {
						run.release(canvas);
					}
				}
			})
			.catch((error: unknown) => live() && fail(error));
	} else {
		fail();
	}

	return () => {
		stopped = true;
		canvas.removeEventListener(CONTEXT_LOST, onLost);
		canvas.removeEventListener(CONTEXT_RESTORED, onRestored);
		free();
	};
}
