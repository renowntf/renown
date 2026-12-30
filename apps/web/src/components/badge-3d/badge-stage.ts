// The live badge's scene: the model (badge-model.ts) turning gently from side
// to side, as it does when TF2 shows it, and spinning once round when it is
// clicked, tapped or pressed: a quick whole turn that overshoots a little and
// springs back to rest. It loads when the badge scrolls into view, and draws
// only while it is on screen. When the browser takes its canvas back, the
// picture of the badge shows again (lib/lost-3d.ts).

import { letContextGo } from "@/lib/gpu-queue";
import { type Watch3D, watch3d } from "@/lib/lost-3d";

import type { BadgeParts } from "./badge-model";

/** How far it turns to each side, in radians, and how long a turn takes. */
const SWAY = 0.42;
const SWAY_SECONDS = 7;
const FPS = 30;
/** Frames a second while it spins, so the turn stays smooth. */
const SPIN_FPS = 60;
const MAX_RATIO = 2;
/** The spin's spring: its stiffness and its damping. Damped just under
 * critical, so it swings about 18 degrees past the turn and settles back in
 * about a second. */
const SPRING = 70;
const DAMPING = 11.5;
/** The spring's own step, in seconds, whatever the frame rate. */
const SPRING_STEP = 1 / 120;
/** How much bigger it gets at full speed, and how fast that is. */
const SPIN_SWELL = 0.07;
const SWELL_SPEED = 28;

interface Stage {
	draw: (seconds: number) => void;
	end: () => void;
	fit: () => void;
	/** Adds one whole turn to the spin. */
	spin: () => void;
	/** Whether it is still turning from a spin. */
	spinning: () => boolean;
}

/** The live badge's handle: stop takes it away; spin answers false while
 * there is no live badge to spin (the picture still shows). */
export interface ShownBadge {
	spin: () => boolean;
	stop: () => void;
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
		letContextGo(renderer.getContext());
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
	const size = badge.root.scale.x;
	// The spin: an angle springing toward its target, one turn per press.
	let angle = 0;
	let speed = 0;
	let target = 0;
	let then = 0;
	const turning = () =>
		Math.abs(target - angle) > 0.002 || Math.abs(speed) > 0.01;
	function springOn(seconds: number) {
		let left = Math.min(0.1, Math.max(0, seconds - then));
		then = seconds;
		while (left > 0 && turning()) {
			const step = Math.min(SPRING_STEP, left);
			speed += (SPRING * (target - angle) - DAMPING * speed) * step;
			angle += speed * step;
			left -= step;
		}
		if (!turning()) {
			// At rest: whole turns are no turn at all.
			angle = 0;
			speed = 0;
			target = 0;
		}
	}
	return {
		draw(seconds) {
			springOn(seconds);
			const turn = (seconds / SWAY_SECONDS) * Math.PI * 2;
			badge.root.rotation.y = Math.sin(turn) * SWAY + angle;
			const swell = Math.min(1, Math.abs(speed) / SWELL_SPEED);
			badge.root.scale.setScalar(size * (1 + SPIN_SWELL * swell));
			renderer.render(scene, camera);
		},
		end,
		fit() {
			const side = Math.max(1, host.clientWidth);
			renderer.setPixelRatio(Math.min(MAX_RATIO, window.devicePixelRatio || 1));
			renderer.setSize(side, side, false);
		},
		spin() {
			target += Math.PI * 2;
		},
		spinning: turning,
	};
}

/**
 * Shows the live badge of `level` inside `host` while it is on screen.
 * `onLive` is told true once its first frame is in, so the picture under it can
 * go, and false when the picture must show again. Answers its handle: the spin, and the function that takes it away.
 */
export function showBadge(
	host: HTMLElement,
	level: number,
	onLive: (live: boolean) => void
): ShownBadge {
	if (
		typeof IntersectionObserver === "undefined" ||
		typeof ResizeObserver === "undefined" ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		return { spin: () => false, stop: () => undefined };
	}
	// Its own canvas each time: one whose context was let go cannot be reused.
	const canvas = document.createElement("canvas");
	let stage: Stage | null = null;
	let watch: Watch3D | null = null;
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
		const fps = stage.spinning() ? SPIN_FPS : FPS;
		if (now - last >= 1000 / fps - 2) {
			last = now;
			started ||= now;
			stage.draw((now - started) / 1000);
			if (!shown) {
				shown = true;
				onLive(true);
			}
		}
		frame = requestAnimationFrame(tick);
	}
	function wake() {
		if (stage && seen && frame === 0) {
			frame = requestAnimationFrame(tick);
		}
	}
	/** The browser took the canvas back: the picture stands in for good. */
	function lose() {
		cancelAnimationFrame(frame);
		frame = 0;
		stage?.end();
		stage = null;
		shown = false;
		canvas.remove();
		onLive(false);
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
			watch = watch3d(canvas, { onLost: lose });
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
	return {
		spin() {
			if (!(stage && shown)) {
				return false;
			}
			stage.spin();
			wake();
			return true;
		},
		stop() {
			stopped = true;
			sight.disconnect();
			sizer.disconnect();
			cancelAnimationFrame(frame);
			watch?.stop();
			stage?.end();
			canvas.remove();
		},
	};
}
