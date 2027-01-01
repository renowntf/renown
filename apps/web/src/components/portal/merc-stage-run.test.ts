import { describe, expect, mock, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import {
	CONTEXT_LOST,
	CONTEXT_RESTORED,
	releaseContext,
	runMercStage,
	STAGE_REBUILDS,
	type StageRun,
	type StageState,
} from "./merc-stage-run";
import type { Stage, StageOptions } from "./merc-stage-scene";

// MercStage's stage when the browser takes its WebGL context back (too many
// contexts, a GPU reset, software GL): the stage fails, so the outline or
// picture shows instead of a blank canvas, and it is built again once when the
// context comes back.

const STYLES = join(import.meta.dir, "..", "..", "styles");
/** The stage classes MercStage is given (className): the loadout card, the
 * robot file and wanted poster, the community boss, the Mann Up debrief, a pose of the
 * Catalog, the merc of a profile picture. */
const STAGE_CLASSES = [
	"lo-stage",
	"rb-stage",
	"cg-model",
	"mu-stage",
	"ps-merc",
	"cos-merc",
];
/** The ones that show a robot, whose picture waits for its model. The merc of
 * the Mann Up debrief has the class's outline, as any merc (class-shape.css). */
const PICTURE_STAGES = ["lo-stage", "rb-stage", "cg-model"];

function cssFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) {
			return cssFiles(path);
		}
		return name.endsWith(".css") ? [path] : [];
	});
}

const READY_OUTLINE = /\.is-ready > \.class-shape \{\s*opacity: 0;/;
const HIDDEN_OUTLINE = /\.is-(failed|loading) > \.class-shape/;

/** A canvas the test can fire context events at. */
function fakeCanvas(): HTMLCanvasElement {
	return new EventTarget() as unknown as HTMLCanvasElement;
}

function fire(canvas: HTMLCanvasElement, type: string): Event {
	const event = new Event(type, { cancelable: true });
	canvas.dispatchEvent(event);
	return event;
}

/** A stage run with a scene builder the test controls. */
function start(
	canvas = fakeCanvas(),
	rebuilds = { left: STAGE_REBUILDS },
	webgl = true
) {
	const states: StageState[] = [];
	const worn: ReadonlySet<string>[] = [];
	const stages: (Stage | null)[] = [];
	const rebuild = mock(() => undefined);
	const release = mock((_canvas: HTMLCanvasElement) => undefined);
	const scene: Stage = {
		dispose: mock(() => undefined),
		spin: () => undefined,
	};
	let built: (stage: Stage) => void = () => undefined;
	let given: StageOptions | null = null;
	const run: StageRun = {
		canvas,
		create: (_canvas, options) => {
			given = options;
			return new Promise((done) => {
				built = done;
			});
		},
		hasWebGL: () => webgl,
		onRebuild: rebuild,
		onRetryable: () => undefined,
		onStage: (stage) => stages.push(stage),
		onState: (state) => states.push(state),
		onWear: (set) => worn.push(set),
		options: {
			fitWidth: true,
			modelUrl: "/robot.glb",
			reducedMotion: true,
			robotLight: true,
			silhouette: false,
		},
		rebuilds,
		release,
	};
	const stop = runMercStage(run);
	return {
		build: (stage: Stage) => built(stage),
		canvas,
		given: () => given as StageOptions | null,
		/** The scene is built and draws. */
		async ready() {
			built(scene);
			await Promise.resolve();
			(given as StageOptions | null)?.onReady();
		},
		rebuild,
		release,
		scene,
		stages,
		states,
		stop,
		worn,
	};
}

describe("a stage whose WebGL context is lost", () => {
	test("fails, so the painted art shows, and frees its scene", async () => {
		const stage = start();
		await stage.ready();
		expect(stage.states).toEqual(["loading", "ready"]);
		const event = fire(stage.canvas, CONTEXT_LOST);
		expect(stage.states.at(-1)).toBe("failed");
		expect(stage.worn.at(-1)?.size).toBe(0);
		expect(stage.scene.dispose).toHaveBeenCalledTimes(1);
		expect(stage.stages.at(-1)).toBeNull();
		// The browser is asked to give the context back, and the lost
		// context is not handed back again.
		expect(event.defaultPrevented).toBe(true);
		expect(stage.release).not.toHaveBeenCalled();
		// A late word from the scene does not make it ready again.
		stage.given()?.onReady();
		expect(stage.states.at(-1)).toBe("failed");
	});

	test("lost before the scene is in: the scene is freed when it lands", async () => {
		const stage = start();
		fire(stage.canvas, CONTEXT_LOST);
		const late: Stage = {
			dispose: mock(() => undefined),
			spin: () => undefined,
		};
		stage.build(late);
		await Promise.resolve();
		expect(late.dispose).toHaveBeenCalledTimes(1);
		expect(stage.release).not.toHaveBeenCalled();
		expect(stage.stages.filter(Boolean)).toEqual([]);
		expect(stage.states).toEqual(["loading", "failed"]);
	});

	test("given back, it is built again once; lost again, the art stays", async () => {
		const rebuilds = { left: STAGE_REBUILDS };
		const first = start(fakeCanvas(), rebuilds);
		await first.ready();
		fire(first.canvas, CONTEXT_LOST);
		fire(first.canvas, CONTEXT_RESTORED);
		expect(first.rebuild).toHaveBeenCalledTimes(1);
		first.stop();
		// The rebuilt stage, on a new canvas, shares the stage's rebuilds.
		const second = start(fakeCanvas(), rebuilds);
		await second.ready();
		fire(second.canvas, CONTEXT_LOST);
		fire(second.canvas, CONTEXT_RESTORED);
		expect(second.rebuild).not.toHaveBeenCalled();
		expect(second.states.at(-1)).toBe("failed");
	});

	test("a context given back that was never lost changes nothing", async () => {
		const stage = start();
		await stage.ready();
		fire(stage.canvas, CONTEXT_RESTORED);
		expect(stage.rebuild).not.toHaveBeenCalled();
		expect(stage.states).toEqual(["loading", "ready"]);
	});

	test("after the stage is gone, its canvas's events do nothing", async () => {
		const stage = start();
		await stage.ready();
		stage.stop();
		expect(stage.scene.dispose).toHaveBeenCalledTimes(1);
		fire(stage.canvas, CONTEXT_LOST);
		fire(stage.canvas, CONTEXT_RESTORED);
		expect(stage.states).toEqual(["loading", "ready"]);
		expect(stage.rebuild).not.toHaveBeenCalled();
	});

	test("a stage that goes away hands its context back at once", async () => {
		const stage = start();
		await stage.ready();
		stage.stop();
		expect(stage.release).toHaveBeenCalledTimes(1);
		expect(stage.release.mock.calls[0]?.[0]).toBe(stage.canvas);
		// Gone before its scene was in: freed and handed back when it lands.
		const early = start();
		early.stop();
		expect(early.release).not.toHaveBeenCalled();
		await early.ready();
		expect(early.scene.dispose).toHaveBeenCalledTimes(1);
		expect(early.release).toHaveBeenCalledTimes(1);
		expect(early.stages.filter(Boolean)).toEqual([]);
	});

	test("releaseContext loses a live context, and leaves a lost one", () => {
		const lose = mock(() => undefined);
		let lostAlready = false;
		const gl = {
			getExtension: (name: string) =>
				name === "WEBGL_lose_context" ? { loseContext: lose } : null,
			isContextLost: () => lostAlready,
		};
		const canvas = {
			getContext: (kind: string) => (kind === "webgl2" ? gl : null),
		} as unknown as HTMLCanvasElement;
		releaseContext(canvas);
		expect(lose).toHaveBeenCalledTimes(1);
		lostAlready = true;
		releaseContext(canvas);
		expect(lose).toHaveBeenCalledTimes(1);
	});

	test("with no WebGL at all the stage fails at once", () => {
		const stage = start(fakeCanvas(), { left: 1 }, false);
		expect(stage.states).toEqual(["failed"]);
		expect(stage.given()).toBeNull();
	});
});

describe("every stage shows its outline or picture unless it is ready", () => {
	const css = cssFiles(STYLES)
		.map((path) => readFileSync(path, "utf8"))
		.join("\n");
	for (const block of STAGE_CLASSES) {
		test(block, () => {
			// The canvas goes when the stage fails.
			expect(css).toMatch(
				new RegExp(
					`\\.${block}\\.is-failed \\.${block}__canvas \\{\\s*display: none;`
				)
			);
		});
	}
	test("only a ready stage hides the outline", () => {
		expect(css).toMatch(READY_OUTLINE);
		expect(css).not.toMatch(HIDDEN_OUTLINE);
	});
	for (const block of PICTURE_STAGES) {
		test(`${block}: only a ready stage hides the picture`, () => {
			expect(css).toMatch(
				new RegExp(
					`\\.${block}\\.is-ready \\.${block}__fallback \\{\\s*opacity: 0;`
				)
			);
			expect(css).not.toMatch(
				new RegExp(`\\.${block}\\.is-(failed|loading) \\.${block}__fallback`)
			);
		});
	}
});
