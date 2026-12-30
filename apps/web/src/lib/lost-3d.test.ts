import { describe, expect, mock, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { watch3d } from "./lost-3d";

// A 3D scene whose canvas the browser takes back (a phone out of graphics
// memory, a driver restart, too many canvases): its still picture shows again,
// never an empty canvas, and it is built again once the canvas is given back.

const SRC = join(import.meta.dir, "..");

function fire(canvas: EventTarget, type: string): Event {
	const event = new Event(type, { cancelable: true });
	canvas.dispatchEvent(event);
	return event;
}

function start() {
	const canvas = new EventTarget();
	const onBack = mock(() => undefined);
	const onLost = mock(() => undefined);
	return { canvas, onBack, onLost, watch: watch3d(canvas, { onBack, onLost }) };
}

describe("watch3d", () => {
	test("says once that the canvas is lost, and asks for it back", () => {
		const { canvas, onBack, onLost } = start();
		expect(fire(canvas, "webglcontextlost").defaultPrevented).toBe(true);
		fire(canvas, "webglcontextlost");
		expect(onLost).toHaveBeenCalledTimes(1);
		expect(onBack).not.toHaveBeenCalled();
	});

	test("says once that it is back, and then watches no more", () => {
		const { canvas, onBack, onLost } = start();
		fire(canvas, "webglcontextlost");
		fire(canvas, "webglcontextrestored");
		fire(canvas, "webglcontextlost");
		fire(canvas, "webglcontextrestored");
		expect(onLost).toHaveBeenCalledTimes(1);
		expect(onBack).toHaveBeenCalledTimes(1);
	});

	test("a canvas given back that was never lost changes nothing", () => {
		const { canvas, onBack } = start();
		fire(canvas, "webglcontextrestored");
		expect(onBack).not.toHaveBeenCalled();
	});

	test("a scene that goes away is not told, unless its canvas was lost", () => {
		const gone = start();
		gone.watch.leave();
		fire(gone.canvas, "webglcontextlost");
		expect(gone.onLost).not.toHaveBeenCalled();
		// Lost first: the outline stands in, and the canvas is still waited for.
		const lost = start();
		fire(lost.canvas, "webglcontextlost");
		lost.watch.leave();
		fire(lost.canvas, "webglcontextrestored");
		expect(lost.onBack).toHaveBeenCalledTimes(1);
	});

	test("stopped, it hears nothing", () => {
		const { canvas, onBack, onLost, watch } = start();
		fire(canvas, "webglcontextlost");
		watch.stop();
		fire(canvas, "webglcontextrestored");
		expect(onLost).toHaveBeenCalledTimes(1);
		expect(onBack).not.toHaveBeenCalled();
	});
});

/** Each file that makes a WebGL canvas, and the file that watches it. */
const WATCHED_BY: Record<string, string> = {
	"components/badge-3d/badge-model-live.ts":
		"components/badge-3d/badge-model-live.ts",
	"components/badge-3d/badge-stage.ts": "components/badge-3d/badge-stage.ts",
	"components/currency-3d/shared-renderer.ts":
		"components/currency-3d/shared-renderer.ts",
	"components/fx/fx-flame.ts": "components/fx/fx-flame.ts",
	"components/lobby/map-scene.ts": "components/lobby/map-backdrop.tsx",
	// createMercRenderer: the loadout's merc and the podium.
	"components/portal/merc-stage-kit.ts": "components/portal/merc-stage-run.ts",
	"components/portal/sheen-stage.ts": "components/portal/sheen-stage.ts",
	"components/squad/lineup-stage.ts": "components/squad/lineup-canvas.ts",
};
const MAKES_3D = /new [\w.]*WebGLRenderer\(|getContext\("webgl2?", \{/;
const WATCHES = /watch3d\(|useWatch3d\(|"webglcontextlost"/;

describe("every 3D scene has an answer to a lost canvas", () => {
	const files = readdirSync(SRC, { recursive: true })
		.map((name) => String(name).replaceAll("\\", "/"))
		.filter((name) => /\.tsx?$/.test(name) && !name.includes(".test."));
	const read = (name: string) => readFileSync(join(SRC, name), "utf8");

	test("the list names every file that makes a WebGL canvas", () => {
		const makers = files.filter((name) => MAKES_3D.test(read(name)));
		expect(makers.sort()).toEqual(Object.keys(WATCHED_BY).sort());
	});
	for (const owner of [
		...new Set(Object.values(WATCHED_BY)),
		"components/portal/use-podium-stage.ts",
	]) {
		test(owner, () => {
			expect(read(owner)).toMatch(WATCHES);
		});
	}
});
