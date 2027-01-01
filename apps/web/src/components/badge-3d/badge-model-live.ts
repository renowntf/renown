// A showcase model (#263) live: the item's GLB on its stage
// (badge-model-stage.ts), swaying gently to and fro. Drag it with a finger or
// the mouse to turn it round; let go and it settles back into its sway.
// three.js loads only once it is on screen, and it draws only while seen. When
// the browser takes its canvas back, the still shows again (lib/lost-3d.ts).

import type * as Three from "three";

import { letContextGo } from "@/lib/gpu-queue";
import { type Watch3D, watch3d } from "@/lib/lost-3d";
import { modelFiles, startModelFile } from "@/lib/model-files";
import { warmUp } from "@/lib/stage-warm-up";
import { loadStageKit } from "@/lib/tf-stage/kit";

import { loadModel, type ModelStage, modelStage } from "./badge-model-stage";

const FPS = 50;
/** The sway: how far each way (radians) and how fast (radians a second). */
const SWAY = 0.3;
const SWAY_SPEED = 0.6;
/** A drag turns the model this much per CSS pixel. */
const DRAG = 0.012;
/** How fast a let-go turn settles back, per second. */
const SETTLE = 3;

interface Live {
	model: Three.Object3D;
	renderer: Three.WebGLRenderer;
	stage: ModelStage;
}

function letGo({ model, renderer, stage }: Live) {
	stage.end();
	model.traverse((node) => {
		const mesh = node as Three.Mesh;
		if (!mesh.isMesh) {
			return;
		}
		mesh.geometry.dispose();
		const materials = Array.isArray(mesh.material)
			? mesh.material
			: [mesh.material];
		for (const material of materials) {
			for (const value of Object.values(material)) {
				if ((value as Three.Texture | null)?.isTexture) {
					(value as Three.Texture).dispose();
				}
			}
			material.dispose();
		}
	});
	renderer.dispose();
	letContextGo(renderer.getContext());
}

/** Shows the model at `file` inside `host` while it is on screen.
 * `onLive` is told true once its first frame is in, so the still under it can
 * go, and false when the still must show again. Answers the function that takes it away. */
export function showModel(
	host: HTMLElement,
	file: string,
	onLive: (live: boolean) => void
): () => void {
	if (
		typeof IntersectionObserver === "undefined" ||
		typeof ResizeObserver === "undefined"
	) {
		return () => undefined;
	}
	const canvas = document.createElement("canvas");
	const early = new AbortController();
	let live: Live | null = null;
	let watch: Watch3D | null = null;
	let asked = false;
	let stopped = false;
	let seen = false;
	let shown = false;
	let frame = 0;
	let last = 0;
	let started = 0;
	// The turn a drag gave, and the pointer that is dragging.
	let spin = 0;
	let dragging: { id: number; x: number } | null = null;

	function fit() {
		if (!live) {
			return;
		}
		const side = Math.max(1, Math.round(host.clientWidth));
		live.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		live.renderer.setSize(side, side, false);
	}
	function tick(now: number) {
		frame = 0;
		if (!(live && seen) || stopped) {
			return;
		}
		if (now - last >= 1000 / FPS - 2) {
			const step = last ? Math.min((now - last) / 1000, 0.1) : 0;
			last = now;
			started ||= now;
			if (!dragging) {
				spin -= spin * Math.min(1, SETTLE * step);
			}
			const sway = Math.sin(((now - started) / 1000) * SWAY_SPEED) * SWAY;
			live.stage.pose(sway + spin);
			live.renderer.render(live.stage.scene, live.stage.camera);
			if (!shown) {
				shown = true;
				onLive(true);
			}
		}
		frame = requestAnimationFrame(tick);
	}
	function wake() {
		if (live && seen && frame === 0) {
			frame = requestAnimationFrame(tick);
		}
	}
	/** The browser took the canvas back: the still stands in for good. */
	function lose() {
		cancelAnimationFrame(frame);
		frame = 0;
		if (live) {
			letGo(live);
			live = null;
		}
		shown = false;
		dragging = null;
		canvas.remove();
		onLive(false);
	}
	async function start() {
		asked = true;
		// The model comes beside the 3D code, not after it.
		startModelFile(file, early.signal);
		try {
			const kit = await loadStageKit();
			const model = await loadModel(kit, file, modelFiles);
			const renderer = new kit.THREE.WebGLRenderer({
				alpha: true,
				antialias: true,
				canvas,
			});
			renderer.setClearColor(0, 0);
			const stage = await modelStage(kit, renderer, model);
			const made = { model, renderer, stage };
			await warmUp({
				camera: stage.camera,
				renderer,
				roots: [model],
				scene: stage.scene,
				stale: () => stopped,
			});
			// Left, or the canvas taken back, while it was made ready.
			if (stopped || renderer.getContext().isContextLost()) {
				letGo(made);
				return;
			}
			live = made;
			watch = watch3d(canvas, { onLost: lose });
			fit();
			host.append(canvas);
			wake();
		} catch {
			// No WebGL, or the model did not load: the still stays.
		}
	}

	function down(event: PointerEvent) {
		if (!shown || dragging) {
			return;
		}
		dragging = { id: event.pointerId, x: event.clientX };
		// Turn the drag into the nearest way round, so it settles back short.
		spin = Math.atan2(Math.sin(spin), Math.cos(spin));
		host.setPointerCapture?.(event.pointerId);
	}
	function move(event: PointerEvent) {
		if (dragging?.id !== event.pointerId) {
			return;
		}
		spin += (event.clientX - dragging.x) * DRAG;
		dragging.x = event.clientX;
	}
	function up(event: PointerEvent) {
		if (dragging?.id === event.pointerId) {
			dragging = null;
			spin = Math.atan2(Math.sin(spin), Math.cos(spin));
		}
	}
	host.addEventListener("pointerdown", down);
	host.addEventListener("pointermove", move);
	host.addEventListener("pointerup", up);
	host.addEventListener("pointercancel", up);

	const sight = new IntersectionObserver((entries) => {
		seen = entries.at(-1)?.isIntersecting ?? false;
		if (seen && !asked) {
			start();
		}
		wake();
	});
	const sizer = new ResizeObserver(fit);
	sight.observe(host);
	sizer.observe(host);
	return () => {
		stopped = true;
		early.abort();
		sight.disconnect();
		sizer.disconnect();
		cancelAnimationFrame(frame);
		host.removeEventListener("pointerdown", down);
		host.removeEventListener("pointermove", move);
		host.removeEventListener("pointerup", up);
		host.removeEventListener("pointercancel", up);
		watch?.stop();
		if (live) {
			letGo(live);
			live = null;
		}
		canvas.remove();
	};
}
