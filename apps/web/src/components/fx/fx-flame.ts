// Inked cartoon flames on page elements: the Aura Clash cel flame
// (flame-shader.ts, MIT) in TF2's colours, rising from behind a token on its
// card (token-fire.ts).
//
// One hidden WebGL2 canvas draws every flame on the page; each flame has its
// own plain 2D canvas, laid over its element, and the picture is copied onto
// it. Browsers cap live WebGL contexts. Without WebGL2, or with reduced
// motion, nothing is drawn and the element stays as it is; turning low
// performance mode on puts the flames out at once. Only flames on screen
// draw, and with many on screen each draws less often, so a full page of
// tokens costs about what a few do.

import { FLAME_FRAGMENT, FLAME_VERTEX } from "./flame-shader";
import { type FxPalette, fxReducedMotion, hexToRgb } from "./fx-palette";

export interface FlameOptions {
	/** Over a dark page (the TF2 menus) or a cream one (paper, cards). */
	dark?: boolean;
	/** Frames a second; a page with many fires draws them at 30. */
	fps?: number;
	/** How tall the flame rises above the element, in CSS px. */
	height?: number;
	/** Leave the element's own box clear (a button), or burn behind it too
	 * (art drawn over the fire). On unless set. */
	hole?: boolean;
	/** Intensity, 0.25 to 1.65: a lick, a fire, a blaze. */
	level?: number;
	/** Sharpness cap. Small fires look fine at 1.5. */
	maxDpr?: number;
	palette: FxPalette;
	/** The element's corner radius in CSS px; a round one is half its size. */
	radius?: number;
	/** Room beside the element for the flame's curl, in CSS px; 0 for an
	 * element that already spans its parent (a bar, a band). */
	side?: number;
	/**
	 * Burn behind this element, inside the host: the fire's canvas then fills
	 * the host exactly (a card), and rises from behind the source (the art on
	 * the card) instead of from the host itself.
	 */
	source?: HTMLElement | null;
	/** The share of the source's box the fire wraps, across and down: a gem
	 * in a bigger image, or wider than the art so tongues show at its sides. */
	sourceCore?: number | [number, number];
	speed?: number;
	/**
	 * Draws the flame as if everything were this many times bigger, then
	 * shrinks it: the flame's shapes are tuned for a 200 px button, and on a
	 * small card they would read as one blob.
	 */
	zoom?: number;
}

export interface Flame {
	dispose: () => void;
	/** Fades the flame to a share of full, 0 to 1, over a moment. */
	lit: (value: number) => void;
	set: (options: Partial<FlameOptions>) => void;
}

interface Entry {
	canvas: HTMLCanvasElement;
	context: CanvasRenderingContext2D;
	drawn: number;
	element: HTMLElement;
	lit: number;
	/** The canvas's place as last set, so a still card is not restyled. */
	placed: string;
	options: Required<Omit<FlameOptions, "source">> & {
		source: HTMLElement | null;
	};
	target: number;
	visible: boolean;
}

interface Gl {
	canvas: HTMLCanvasElement;
	gl: WebGL2RenderingContext;
	uniforms: Record<string, WebGLUniformLocation | null>;
}

const UNIFORMS = [
	"uRes",
	"uTime",
	"uDpr",
	"uDark",
	"uBox",
	"uRad",
	"uLit",
	"uLevel",
	"uHeight",
	"uSpeed",
	"uOuter",
	"uMid",
	"uCore",
	"uRim",
	"uHole",
] as const;

/** Room under it, for the glow. */
const FOOT = 8;
/** Flames on screen that draw at their full rate; with more, each draws
 * less often, sharing the same work. */
const FULL_RATE_FLAMES = 6;

const entries = new Set<Entry>();
let shared: Gl | null | undefined;
let frame = 0;
let watcher: IntersectionObserver | null = null;
const byCanvas = new WeakMap<Element, Entry>();

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
	const shader = gl.createShader(type);
	if (!shader) {
		return null;
	}
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		gl.deleteShader(shader);
		return null;
	}
	return shader;
}

function makeGl(): Gl | null {
	const canvas = document.createElement("canvas");
	const gl = canvas.getContext("webgl2", {
		alpha: true,
		antialias: false,
		premultipliedAlpha: true,
		preserveDrawingBuffer: true,
	});
	if (!gl) {
		return null;
	}
	const vertex = compile(gl, gl.VERTEX_SHADER, FLAME_VERTEX);
	const fragment = compile(gl, gl.FRAGMENT_SHADER, FLAME_FRAGMENT);
	const program = gl.createProgram();
	if (!(vertex && fragment && program)) {
		return null;
	}
	gl.attachShader(program, vertex);
	gl.attachShader(program, fragment);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		return null;
	}
	// biome-ignore lint/correctness/useHookAtTopLevel: WebGL's useProgram, not a React hook.
	gl.useProgram(program);
	const buffer = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	gl.bufferData(
		gl.ARRAY_BUFFER,
		new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
		gl.STATIC_DRAW
	);
	const at = gl.getAttribLocation(program, "aPos");
	gl.enableVertexAttribArray(at);
	gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
	const uniforms: Gl["uniforms"] = {};
	for (const name of UNIFORMS) {
		uniforms[name] = gl.getUniformLocation(program, name);
	}
	canvas.addEventListener("webglcontextlost", () => {
		shared = null;
		for (const entry of entries) {
			entry.canvas.remove();
		}
	});
	return { canvas, gl, uniforms };
}

function glFor(): Gl | null {
	if (shared === undefined) {
		shared = makeGl();
	}
	return shared;
}

interface Shape {
	/** The box the fire wraps, in the canvas, CSS px: centre and half sizes. */
	box: [number, number, number, number];
	height: number;
	width: number;
}

/** Where the canvas goes and the box the fire wraps. Around the element and
 * tall enough for the flame above it; or, with a source, filling the host. */
function shape(entry: Entry): Shape {
	const { element, options } = entry;
	const { source } = options;
	if (source) {
		const host = element.getBoundingClientRect();
		const art = source.getBoundingClientRect();
		const core = options.sourceCore;
		const [across, down] = typeof core === "number" ? [core, core] : core;
		return {
			box: [
				art.left - host.left + art.width / 2,
				art.top - host.top + art.height / 2,
				(art.width * across) / 2,
				(art.height * down) / 2,
			],
			height: element.clientHeight,
			width: element.clientWidth,
		};
	}
	const width = element.offsetWidth + options.side * 2;
	return {
		box: [
			width / 2,
			options.height + element.offsetHeight / 2,
			element.offsetWidth / 2,
			element.offsetHeight / 2,
		],
		height: element.offsetHeight + options.height + FOOT,
		width,
	};
}

function place(entry: Entry, size: Shape) {
	const { canvas, options } = entry;
	const inside = options.source !== null;
	const left = inside ? "0" : `${-options.side}px`;
	const top = inside ? "0" : `${-options.height}px`;
	const placed = `${left} ${top} ${size.width} ${size.height}`;
	if (placed === entry.placed) {
		return;
	}
	entry.placed = placed;
	canvas.style.left = left;
	canvas.style.top = top;
	canvas.style.width = `${size.width}px`;
	canvas.style.height = `${size.height}px`;
}

/** Tells the shader what to draw this frame. */
function setUniforms(
	state: Gl,
	entry: Entry,
	size: Shape,
	[width, height, ratio, seconds]: [number, number, number, number]
) {
	const { gl, uniforms } = state;
	const { options } = entry;
	const { palette, zoom } = options;
	const at = (name: (typeof UNIFORMS)[number]) => uniforms[name] ?? null;
	gl.uniform2f(at("uRes"), width, height);
	gl.uniform1f(at("uTime"), seconds);
	gl.uniform1f(at("uDpr"), ratio / zoom);
	gl.uniform1f(at("uDark"), options.dark ? 1 : 0);
	const [x, y, w, h] = size.box;
	gl.uniform4f(at("uBox"), x * zoom, y * zoom, w * zoom, h * zoom);
	gl.uniform1f(at("uRad"), options.radius * zoom);
	gl.uniform1f(at("uLit"), entry.lit);
	gl.uniform1f(at("uLevel"), options.level);
	gl.uniform1f(at("uHeight"), options.height * zoom);
	gl.uniform1f(at("uSpeed"), options.speed);
	gl.uniform3fv(at("uOuter"), hexToRgb(palette.outer));
	gl.uniform3fv(at("uMid"), hexToRgb(palette.mid));
	gl.uniform3fv(at("uCore"), hexToRgb(palette.core));
	gl.uniform3fv(at("uRim"), hexToRgb(palette.ink));
	gl.uniform1f(at("uHole"), options.hole ? 1 : 0);
}

function draw(state: Gl, entry: Entry, seconds: number) {
	const { gl } = state;
	const { canvas, context, options } = entry;
	const ratio = Math.min(window.devicePixelRatio || 1, options.maxDpr);
	const size = shape(entry);
	place(entry, size);
	const width = Math.round(size.width * ratio);
	const height = Math.round(size.height * ratio);
	if (width < 2 || height < 2) {
		return;
	}
	if (canvas.width !== width || canvas.height !== height) {
		canvas.width = width;
		canvas.height = height;
	}
	const glCanvas = state.canvas;
	if (glCanvas.width < width || glCanvas.height < height) {
		glCanvas.width = Math.max(glCanvas.width, width);
		glCanvas.height = Math.max(glCanvas.height, height);
	}
	gl.viewport(0, 0, width, height);
	gl.enable(gl.SCISSOR_TEST);
	gl.scissor(0, 0, width, height);
	gl.clearColor(0, 0, 0, 0);
	gl.clear(gl.COLOR_BUFFER_BIT);
	setUniforms(state, entry, size, [width, height, ratio, seconds]);
	gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

	context.clearRect(0, 0, width, height);
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = "high";
	context.drawImage(
		glCanvas,
		0,
		glCanvas.height - height,
		width,
		height,
		0,
		0,
		width,
		height
	);
}

function clearAll() {
	for (const entry of entries) {
		entry.context.clearRect(0, 0, entry.canvas.width, entry.canvas.height);
	}
}

function loop(now: number) {
	frame = 0;
	const state = glFor();
	if (!state || document.hidden) {
		return;
	}
	// Low performance mode came on: the flames go out, the cards stay.
	if (fxReducedMotion()) {
		clearAll();
		return;
	}
	let onScreen = 0;
	for (const entry of entries) {
		if (entry.visible) {
			onScreen += 1;
		}
	}
	const share = Math.min(1, FULL_RATE_FLAMES / Math.max(1, onScreen));
	let moving = false;
	for (const entry of entries) {
		// Ease toward the asked brightness.
		entry.lit += (entry.target - entry.lit) * 0.16;
		if (Math.abs(entry.target - entry.lit) < 0.01) {
			entry.lit = entry.target;
		}
		if (!entry.visible || (entry.lit === 0 && entry.target === 0)) {
			entry.context.clearRect(0, 0, entry.canvas.width, entry.canvas.height);
			continue;
		}
		moving = true;
		// Fewer frames when asked: skip until the next one is due.
		if (now - entry.drawn < 1000 / (entry.options.fps * share) - 4) {
			continue;
		}
		entry.drawn = now;
		draw(state, entry, now / 1000);
	}
	if (moving) {
		frame = requestAnimationFrame(loop);
	}
}

function wake() {
	if (!frame && entries.size > 0) {
		frame = requestAnimationFrame(loop);
	}
}

let watchingPage = false;

/** Back on the tab, the flames pick up again. */
function watchPage() {
	if (watchingPage) {
		return;
	}
	watchingPage = true;
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden) {
			wake();
		}
	});
}

/** True when this page can draw flames: WebGL2, and motion is welcome. */
export function canFlame(): boolean {
	return !fxReducedMotion() && glFor() !== null;
}

/**
 * Lights a flame behind the element. The element must be positioned (relative
 * is fine). Answers null without WebGL2 or with reduced motion: the element
 * then shows as it always did.
 */
export function mountFlame(
	element: HTMLElement,
	options: FlameOptions
): Flame | null {
	if (!canFlame()) {
		return null;
	}
	const canvas = document.createElement("canvas");
	canvas.className = "fx-flame";
	canvas.setAttribute("aria-hidden", "true");
	const context = canvas.getContext("2d");
	if (!context) {
		return null;
	}
	element.prepend(canvas);
	const entry: Entry = {
		canvas,
		context,
		drawn: 0,
		element,
		lit: 0,
		options: {
			dark: true,
			fps: 60,
			height: 46,
			hole: true,
			level: 0.9,
			maxDpr: 2,
			radius: 8,
			side: 26,
			sourceCore: 1,
			speed: 1,
			zoom: 1,
			...options,
			source: options.source ?? null,
		},
		placed: "",
		target: 1,
		visible: true,
	};
	entries.add(entry);
	byCanvas.set(element, entry);
	watcher ??= new IntersectionObserver(
		(seen) => {
			for (const item of seen) {
				const found = byCanvas.get(item.target);
				if (found) {
					found.visible = item.isIntersecting;
				}
			}
			wake();
		},
		{ rootMargin: "60px" }
	);
	watcher.observe(element);
	place(entry, shape(entry));
	watchPage();
	wake();
	return {
		dispose() {
			entries.delete(entry);
			watcher?.unobserve(element);
			canvas.remove();
		},
		lit(value) {
			entry.target = Math.max(0, Math.min(1, value));
			wake();
		},
		set(next) {
			Object.assign(entry.options, next, {
				source: next.source ?? entry.options.source,
			});
			wake();
		},
	};
}
