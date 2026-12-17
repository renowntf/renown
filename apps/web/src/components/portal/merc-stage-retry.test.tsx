import { describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import {
	loadModelFile,
	MODEL_TRIES,
	type ModelFailure,
} from "@/lib/model-load";

import {
	retryAfterState,
	type StageRetry,
	StageRetryButton,
} from "./merc-stage-retry";
import {
	runMercStage,
	STAGE_REBUILDS,
	type StageRun,
	type StageState,
} from "./merc-stage-run";
import type { Stage } from "./merc-stage-scene";

// A MercStage (the loadout card, the robot file, the community boss, the
// Mann Up debrief) whose model download fails: tried again, it shows the
// model; failing every try, the painted art stays with a "Load 3D" button,
// and each failed try is logged with the file and the reason.

const MODEL = "/assets/renown/models/tank.glb";
/** The button sits over the stage. */
const PLACED = /\.stage-retry \{[^}]*position: absolute;/;
const noop = () => undefined;
const STYLES = join(import.meta.dir, "..", "..", "styles");

/** A canvas: the run only listens to it. */
function fakeCanvas(): HTMLCanvasElement {
	return new EventTarget() as unknown as HTMLCanvasElement;
}

/**
 * A stage run whose scene downloads its model as merc-stage-scene.ts does,
 * through loadModelFile, from a server that fails the first `failing` tries.
 */
async function stageWithServer(failing: number) {
	const states: StageState[] = [];
	const failures: ModelFailure[] = [];
	const retryable = mock(() => undefined);
	let asked = 0;
	const fetchFile = (() => {
		asked += 1;
		return Promise.resolve(
			asked <= failing
				? new Response("", { status: 503 })
				: new Response(new Uint8Array([7]))
		);
	}) as unknown as typeof fetch;
	let settled: Promise<unknown> = Promise.resolve();
	const scene: Stage = { dispose: () => undefined, spin: () => undefined };
	const run: StageRun = {
		canvas: fakeCanvas(),
		create: (_canvas, options) => {
			settled = loadModelFile(options.modelUrl, () => Promise.resolve(scene), {
				fetchFile,
				report: (failure) => failures.push(failure),
				wait: () => Promise.resolve(),
			}).then(
				() => options.onReady(),
				(error: unknown) => options.onFail(error)
			);
			return Promise.resolve(scene);
		},
		hasWebGL: () => true,
		onRebuild: () => undefined,
		onRetryable: retryable,
		onStage: () => undefined,
		onState: (state) => states.push(state),
		onWear: () => undefined,
		options: {
			fitWidth: true,
			modelUrl: MODEL,
			reducedMotion: true,
			robotLight: true,
			silhouette: false,
		},
		rebuilds: { left: STAGE_REBUILDS },
		release: () => undefined,
	};
	const stop = runMercStage(run);
	await settled;
	return { asked: () => asked, failures, retryable, states, stop };
}

describe("a stage whose model download fails", () => {
	test("the first time tries again and shows the model", async () => {
		const stage = await stageWithServer(1);
		expect(stage.asked()).toBe(2);
		expect(stage.states).toEqual(["loading", "ready"]);
		expect(stage.retryable).not.toHaveBeenCalled();
		expect(stage.failures).toEqual([
			{
				attempt: 1,
				file: MODEL,
				final: false,
				reason: "HttpError: HTTP 503",
				tries: MODEL_TRIES,
			},
		]);
		stage.stop();
	});

	test("every time keeps the art, offers Load 3D and logs each try", async () => {
		const stage = await stageWithServer(MODEL_TRIES);
		expect(stage.asked()).toBe(MODEL_TRIES);
		expect(stage.states).toEqual(["loading", "failed"]);
		expect(stage.retryable).toHaveBeenCalledTimes(1);
		expect(stage.failures.map((f) => [f.file, f.reason, f.final])).toEqual([
			[MODEL, "HttpError: HTTP 503", false],
			[MODEL, "HttpError: HTTP 503", false],
			[MODEL, "HttpError: HTTP 503", true],
		]);
		stage.stop();
	});

	test("Load 3D builds it again, downloading afresh", async () => {
		// The button's press builds a new run; the server is fine by then.
		const failed = await stageWithServer(MODEL_TRIES);
		failed.stop();
		const again = await stageWithServer(0);
		expect(again.asked()).toBe(1);
		expect(again.states).toEqual(["loading", "ready"]);
	});
});

describe("a stage that fails for another reason", () => {
	test("offers no Load 3D", async () => {
		const retryable = mock(() => undefined);
		const states: StageState[] = [];
		runMercStage({
			canvas: fakeCanvas(),
			create: () => Promise.reject(new Error("no WebGL2")),
			hasWebGL: () => true,
			onRebuild: () => undefined,
			onRetryable: retryable,
			onStage: () => undefined,
			onState: (state) => states.push(state),
			onWear: () => undefined,
			options: {
				fitWidth: false,
				modelUrl: MODEL,
				reducedMotion: true,
				robotLight: false,
				silhouette: false,
			},
			rebuilds: { left: STAGE_REBUILDS },
			release: () => undefined,
		});
		await new Promise((done) => setTimeout(done, 0));
		expect(states).toEqual(["loading", "failed"]);
		expect(retryable).not.toHaveBeenCalled();
	});
});

describe("the Load 3D button", () => {
	test("follows the stage: offered, loading after a press, gone once in", () => {
		let retry: StageRetry = "offer";
		// Pressed: loading, and it stays while the stage loads.
		retry = "trying";
		retry = retryAfterState(retry, "loading");
		expect(retry).toBe("trying");
		expect(retryAfterState(retry, "ready")).toBe("none");
		// Failed again: gone, until the run says the download failed.
		expect(retryAfterState(retry, "failed")).toBe("none");
		// A stage that loads something else drops an old offer.
		expect(retryAfterState("offer", "loading")).toBe("none");
	});

	test("is a real button, named for whose model it loads", () => {
		const press = mock(() => undefined);
		const html = renderToStaticMarkup(
			<StageRetryButton label="Giant Soldier" onRetry={press} retry="offer" />
		);
		expect(html).toContain(
			'<button aria-label="Load 3D model of Giant Soldier"'
		);
		expect(html).toContain('class="rn-btn rn-btn--sm stage-retry"');
		expect(html).toContain('type="button"');
		expect(html).toContain(">Load 3D</button>");
		expect(html).not.toContain("aria-disabled");
	});

	test("says it is loading after a press", () => {
		const html = renderToStaticMarkup(
			<StageRetryButton label="Soldier" onRetry={noop} retry="trying" />
		);
		expect(html).toContain('aria-busy="true"');
		expect(html).toContain('aria-disabled="true"');
		expect(html).toContain('aria-label="Loading 3D model of Soldier"');
		expect(html).toContain(">Loading 3D</button>");
	});

	test("is not there when nothing failed", () => {
		expect(
			renderToStaticMarkup(
				<StageRetryButton label="Soldier" onRetry={noop} retry="none" />
			)
		).toBe("");
	});

	test("is styled and placed over the stage", () => {
		const shapes = readFileSync(join(STYLES, "shapes.css"), "utf8");
		expect(shapes).toContain('@import "./shapes/stage-retry.css";');
		const css = readFileSync(join(STYLES, "shapes", "stage-retry.css"), "utf8");
		expect(css).toMatch(PLACED);
	});
});
