// The live badge's scene: the model (badge-model.ts) turning gently from side
// to side, as it does when TF2 shows it. It loads when the badge scrolls into
// view, and draws only while it is on screen.

import type { BadgeParts } from "./badge-model";

/** How far it turns to each side, in radians, and how long a turn takes. */
const SWAY = 0.42;
const SWAY_SECONDS = 7;
const FPS = 30;
const MAX_RATIO = 2;

interface Stage {
	draw: (seconds: number) => void;
	end: () => void;
	fit: () => void;
}

async function build(
	canvas: HTMLCanvasElement,
	host: HTMLElement,
	level: number
): Promise<Stage> {
	const [THREE, { BADGE_CAMERA, loadBadge }] = await Promise.all([
		import("three"),
		import("./badge-model"),
	]);
	const renderer = new THREE.WebGLRenderer({
		alpha: true,
		antialias: true,
		canvas,
		powerPreference: "low-power",
	});
	renderer.setClearColor(0, 0);
	const end = () => {
		renderer.dispose();
		renderer.forceContextLoss();
	};
	let badge: BadgeParts;
	try {
		badge = await loadBadge(THREE);
	} catch (error) {
		end();
		throw error;
	}
	badge.wear(level);
	const scene = new THREE.Scene();
	scene.add(badge.root);
	const camera = new THREE.PerspectiveCamera(BADGE_CAMERA.fov, 1, 1, 200);
	camera.position.set(0, 0, BADGE_CAMERA.distance);
	return {
		draw(seconds) {
			const turn = (seconds / SWAY_SECONDS) * Math.PI * 2;
			badge.root.rotation.y = Math.sin(turn) * SWAY;
			renderer.render(scene, camera);
		},
		end,
		fit() {
			const side = Math.max(1, host.clientWidth);
			renderer.setPixelRatio(Math.min(MAX_RATIO, window.devicePixelRatio || 1));
			renderer.setSize(side, side, false);
		},
	};
}

/**
 * Shows the live badge of `level` inside `host` while it is on screen.
 * `onDrawn` is called once its first frame is in, so the picture under it can
 * go. Returns the function that takes it away.
 */
export function showBadge(
	host: HTMLElement,
	level: number,
	onDrawn: () => void
): () => void {
	if (
		typeof IntersectionObserver === "undefined" ||
		typeof ResizeObserver === "undefined" ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		return () => undefined;
	}
	// Its own canvas each time: one whose context was let go cannot be reused.
	const canvas = document.createElement("canvas");
	let stage: Stage | null = null;
	let asked = false;
	let stopped = false;
	let seen = false;
	let shown = false;
	let frame = 0;
	let last = 0;
	let started = 0;

	function tick(now: number) {
		frame = 0;
		if (!(stage && seen) || stopped) {
			return;
		}
		if (now - last >= 1000 / FPS - 2) {
			last = now;
			started ||= now;
			stage.draw((now - started) / 1000);
			if (!shown) {
				shown = true;
				onDrawn();
			}
		}
		frame = requestAnimationFrame(tick);
	}
	function wake() {
		if (stage && seen && frame === 0) {
			frame = requestAnimationFrame(tick);
		}
	}
	async function start() {
		asked = true;
		try {
			const made = await build(canvas, host, level);
			if (stopped) {
				made.end();
				return;
			}
			stage = made;
			made.fit();
			host.append(canvas);
			wake();
		} catch {
			// No WebGL, or the model did not load: the picture stays.
		}
	}

	const sight = new IntersectionObserver((entries) => {
		seen = entries.at(-1)?.isIntersecting ?? false;
		if (seen && !asked) {
			start();
		}
		wake();
	});
	const sizer = new ResizeObserver(() => stage?.fit());
	sight.observe(host);
	sizer.observe(host);
	return () => {
		stopped = true;
		sight.disconnect();
		sizer.disconnect();
		cancelAnimationFrame(frame);
		stage?.end();
		canvas.remove();
	};
}
