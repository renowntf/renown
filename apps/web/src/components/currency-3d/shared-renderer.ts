// One WebGL renderer for every live currency icon on the page, each kind on
// its own stage: the Australium bar, and the old crystal (shard-stage.ts), kept
// in code though nothing draws it since Renown has one currency (#178). A browser
// allows only a handful of WebGL canvases at once, and each costs memory, so
// the icons are plain 2D canvases: each frame the stage is drawn once, at the
// largest icon's size, and copied into every icon that is on screen once the
// graphics card has finished it (picture-line.ts), so the page never waits.
//
// three.js loads only once an icon is in view, the page itself is done loading
// (the top bar's purse is in view from the start) and no merc is on his way
// (lib/merc-first.ts). Icons off screen are skipped and the loop stops when
// none is in view. With reduced motion nothing turns, so three.js is not loaded
// and the still picture stays; if it is switched on later, each live icon rests
// on one still frame. When the browser takes the renderer's canvas back, every
// icon shows its still picture again, and turns again once it is given back
// (lib/lost-3d.ts).

import type * as Three from "three";

import { REBUILDS, watch3d } from "@/lib/lost-3d";
import { markDrawing } from "@/lib/gpu-queue";
import { mercsIn } from "@/lib/merc-first";
import { type PageTurns, pageTurns, warmUp } from "@/lib/stage-warm-up";

import { afterPageLoad } from "../shell/warm-later";
import {
	BAR_ASPECT,
	BAR_MOTION,
	type BarStage,
	createBarStage,
	STILL_TIME,
} from "./bar-stage";
import { type PictureLine, pictureLine } from "./picture-line";
import { createShardStage } from "./shard-stage";

/** The kinds of live currency icon, each drawn on its own stage. */
export type CurrencyKind = "bar" | "shard";

interface Icon {
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	drawn: boolean;
	height: number;
	kind: CurrencyKind;
	onLive: (live: boolean) => void;
	/** When a click set the bar spinning (performance.now()), or null. */
	spunAt: number | null;
	visible: boolean;
	width: number;
}

/** One drawing of a stage, for the icons that show it. */
interface Picture {
	group: Icon[];
	seconds: number;
	/** How far the bar has spun from a click, in radians. */
	spin: number;
	stage: BarStage;
}

interface Engine {
	/** The pictures of the turning icons, drawn and then copied. */
	line: PictureLine<Picture>;
	renderer: Three.WebGLRenderer;
	/** Each kind's stage, built when its first icon shows. */
	stages: Map<CurrencyKind, BarStage>;
	THREE: typeof Three;
}

/** Frames a second while turning: the motion is slow, so 30 is plenty. */
const FPS = 30;
/** The largest picture drawn, in device pixels across. */
const MAX_WIDTH = 512;

const icons = new Set<Icon>();
let engine: Promise<Engine | null> | null = null;
let ready: Engine | null = null;
let observer: IntersectionObserver | null = null;
let sizer: ResizeObserver | null = null;
let frameId = 0;
let lastFrame = 0;
let renderWidth = 0;
let renderHeight = 0;

/** The page's turns, but a merc on his way goes before the next one. */
const afterMercs: PageTurns = {
	next: async () => {
		await pageTurns.next();
		await mercsIn();
	},
	now: pageTurns.now,
};

function stillOnly(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

async function startEngine(): Promise<Engine | null> {
	await new Promise<void>((done) => {
		afterPageLoad(() => done());
	});
	// A merc on his way is what the player waits for: he goes first.
	await mercsIn();
	try {
		const THREE = await import("three");
		const renderer = new THREE.WebGLRenderer({
			alpha: true,
			antialias: true,
			powerPreference: "low-power",
			preserveDrawingBuffer: true,
		});
		renderer.toneMapping = THREE.ACESFilmicToneMapping;
		renderer.toneMappingExposure = 1.05;
		renderer.setClearColor(0x00_00_00, 0);
		watch3d(renderer.domElement, {
			onBack: startAgain,
			onLost: () => loseEngine(renderer),
		});
		const gl: Engine = {
			line: pictureLine({
				copy: ({ group }) => copyTo(gl, group),
				draw: (picture) => render(gl, picture),
				mark: () =>
					markDrawing(renderer.getContext() as WebGL2RenderingContext),
			}),
			renderer,
			stages: new Map(),
			THREE,
		};
		ready = gl;
		return gl;
	} catch {
		// No WebGL: every icon keeps its still picture.
		return null;
	}
}

const building = new Map<CurrencyKind, Promise<BarStage | null>>();
let rebuilds = REBUILDS;

/** The context is gone: a copy of it would be empty, so the stills show. */
function loseEngine(renderer: Three.WebGLRenderer) {
	ready?.line.clear();
	ready = null;
	engine = Promise.resolve(null);
	building.clear();
	renderWidth = 0;
	renderHeight = 0;
	cancelAnimationFrame(frameId);
	frameId = 0;
	renderer.dispose();
	for (const icon of icons) {
		icon.spunAt = null;
		if (icon.drawn) {
			icon.drawn = false;
			icon.onLive(false);
		}
	}
}

/** The context is back: a new renderer for the icons in view. */
function startAgain() {
	if (rebuilds <= 0) {
		return;
	}
	rebuilds -= 1;
	engine = null;
	for (const icon of icons) {
		startIcon(icon);
	}
}

/** Builds a kind's stage once; null where it cannot be built. */
function stageFor(gl: Engine, kind: CurrencyKind): Promise<BarStage | null> {
	let stage = building.get(kind);
	if (!stage) {
		// Before the reflection is drawn: a canvas made after it waits for it.
		fitRenderer(
			gl,
			[...icons].filter((icon) => icon.visible)
		);
		const create = kind === "shard" ? createShardStage : createBarStage;
		stage = create(gl.THREE, gl.renderer)
			.then(async (made) => {
				await warmUp({
					camera: made.camera,
					renderer: gl.renderer,
					roots: [made.scene],
					scene: made.scene,
					stale: () => ready !== gl,
					turns: afterMercs,
				});
				gl.stages.set(kind, made);
				return made;
			})
			.catch(() => null);
		building.set(kind, stage);
	}
	return stage;
}

function iconOf(canvas: Element): Icon | undefined {
	for (const icon of icons) {
		if (icon.canvas === canvas) {
			return icon;
		}
	}
}

/** The picture's own box inside an icon's box: as large as fits, centred. */
function fitted(icon: Icon): { x: number; y: number; w: number; h: number } {
	const w = Math.min(icon.width, icon.height * BAR_ASPECT);
	const h = w / BAR_ASPECT;
	return { h, w, x: (icon.width - w) / 2, y: (icon.height - h) / 2 };
}

/** Sizes the shared drawing to the largest icon in view. */
function fitRenderer(gl: Engine, visible: Icon[]) {
	let width = 0;
	for (const icon of visible) {
		width = Math.max(width, fitted(icon).w);
	}
	width = Math.min(MAX_WIDTH, Math.max(16, Math.ceil(width)));
	const height = Math.round(width / BAR_ASPECT);
	if (width !== renderWidth || height !== renderHeight) {
		renderWidth = width;
		renderHeight = height;
		gl.renderer.setSize(width, height, false);
	}
}

/** How far a clicked bar has spun past its turn, in radians: whole turns
 * that start fast and settle, so it lands where it was. 0 once done. */
function spinOf(icon: Icon, now: number): number {
	if (icon.spunAt === null) {
		return 0;
	}
	const run = (now - icon.spunAt) / BAR_MOTION.spinMs;
	if (run >= 1) {
		icon.spunAt = null;
		return 0;
	}
	const eased = 1 - (1 - run) ** 3;
	return eased * BAR_MOTION.spinTurns * Math.PI * 2;
}

/** Copies the picture just drawn into the icons. */
function copyTo(gl: Engine, group: Icon[]) {
	const source = gl.renderer.domElement;
	for (const icon of group) {
		const { canvas, ctx } = icon;
		if (canvas.width !== icon.width || canvas.height !== icon.height) {
			canvas.width = icon.width;
			canvas.height = icon.height;
		}
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		const box = fitted(icon);
		ctx.drawImage(source, box.x, box.y, box.w, box.h);
		if (!icon.drawn) {
			icon.drawn = true;
			icon.onLive(true);
		}
	}
}

function render(gl: Engine, { seconds, spin, stage }: Picture) {
	stage.pose(seconds, spin);
	gl.renderer.render(stage.scene, stage.camera);
}

/** The pictures these icons need at a moment, with the shared drawing sized
 * for them. */
function picturesOf(gl: Engine, seconds: number, visible: Icon[]): Picture[] {
	// A lost context draws nothing, and loseEngine is about to be told.
	if (visible.length === 0 || gl.renderer.getContext().isContextLost()) {
		return [];
	}
	fitRenderer(gl, visible);
	return [...gl.stages].flatMap(([kind, stage]) =>
		picturesOfKind(
			stage,
			seconds,
			visible.filter((icon) => icon.kind === kind)
		)
	);
}

/** One kind's pictures: the icons at rest share one; one spinning from a
 * click gets its own. */
function picturesOfKind(
	stage: BarStage,
	seconds: number,
	group: Icon[]
): Picture[] {
	const now = performance.now();
	const resting: Icon[] = [];
	const pictures: Picture[] = [];
	for (const icon of group) {
		const spin = spinOf(icon, now);
		if (spin === 0) {
			resting.push(icon);
		} else {
			pictures.push({ group: [icon], seconds, spin, stage });
		}
	}
	if (resting.length > 0) {
		pictures.push({ group: resting, seconds, spin: 0, stage });
	}
	return pictures;
}

function tick(now: number) {
	frameId = 0;
	if (!ready || stillOnly()) {
		return;
	}
	const gl = ready;
	const visible = [...icons].filter((icon) => icon.visible);
	if (visible.length === 0) {
		return;
	}
	gl.line.step(() => {
		if (now - lastFrame < 1000 / FPS - 2) {
			return [];
		}
		lastFrame = now;
		return picturesOf(gl, now / 1000, visible);
	});
	frameId = requestAnimationFrame(tick);
}

/** Starts the loop, or draws one still frame when motion is reduced. */
function wake(icon?: Icon) {
	if (!ready) {
		return;
	}
	if (stillOnly()) {
		const still = icon ? [icon] : [...icons].filter((one) => one.visible);
		ready.line.clear();
		for (const picture of picturesOf(ready, STILL_TIME, still)) {
			render(ready, picture);
			copyTo(ready, picture.group);
		}
		return;
	}
	if (frameId === 0) {
		frameId = requestAnimationFrame(tick);
	}
}

function measure(icon: Icon, box: { width: number; height: number }) {
	const ratio = Math.min(2, window.devicePixelRatio || 1);
	icon.width = Math.max(1, Math.round(box.width * ratio));
	icon.height = Math.max(1, Math.round(box.height * ratio));
}

/** Starts the renderer and the icon's stage, for an icon in view. */
function startIcon(icon: Icon) {
	if (!icon.visible || stillOnly()) {
		return;
	}
	engine ??= startEngine();
	engine
		.then((gl) => (gl ? stageFor(gl, icon.kind) : null))
		.then(() => wake(icon));
}

function watchers() {
	if (!observer) {
		observer = new IntersectionObserver((entries) => {
			for (const entry of entries) {
				const icon = iconOf(entry.target);
				if (!icon) {
					continue;
				}
				icon.visible = entry.isIntersecting;
				measure(icon, entry.boundingClientRect);
				startIcon(icon);
			}
		});
	}
	if (!sizer) {
		sizer = new ResizeObserver((entries) => {
			for (const entry of entries) {
				const icon = iconOf(entry.target);
				if (icon) {
					measure(icon, entry.contentRect);
					wake(icon);
				}
			}
		});
	}
	return { observer, sizer };
}

/** True where the page can draw live icons at all. */
export function canDrawLive(): boolean {
	return (
		typeof window !== "undefined" &&
		typeof IntersectionObserver !== "undefined" &&
		typeof ResizeObserver !== "undefined" &&
		typeof window.matchMedia === "function"
	);
}

/**
 * Spins the icon in `canvas` round twice, as a click's answer. Answers false
 * where it cannot (no live bar yet, or reduced motion), so the caller can
 * answer another way.
 */
export function spinIcon(canvas: HTMLCanvasElement): boolean {
	const icon = iconOf(canvas);
	if (!(icon?.drawn && ready) || stillOnly()) {
		return false;
	}
	icon.spunAt = performance.now();
	wake(icon);
	return true;
}

/**
 * Draws the live `kind` into `canvas` while it is on screen. `onLive` is told
 * true once its first frame is in, so the still under it can go, and false when
 * the still must show again. Returns the function that stops it.
 */
export function watchIcon(
	canvas: HTMLCanvasElement,
	onLive: (live: boolean) => void,
	kind: CurrencyKind = "bar"
): () => void {
	const ctx = canDrawLive() ? canvas.getContext("2d") : null;
	if (!ctx) {
		return () => undefined;
	}
	const icon: Icon = {
		canvas,
		ctx,
		drawn: false,
		height: 0,
		kind,
		onLive,
		spunAt: null,
		visible: false,
		width: 0,
	};
	icons.add(icon);
	const watch = watchers();
	watch.observer.observe(canvas);
	watch.sizer.observe(canvas);
	return () => {
		icons.delete(icon);
		watch.observer.unobserve(canvas);
		watch.sizer.unobserve(canvas);
	};
}
