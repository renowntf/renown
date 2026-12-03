// The six unusual effects drawn in the browser, ported from the prototype in
// renown-art/unusual-proto. Each effect draws in a 260 x 260 box with the
// avatar at (55, 80) to (205, 230), so the avatar's top edge, where the hat
// sits, is at y = 80. An effect has a back layer (behind the avatar) and a
// front layer (over the avatar and hat), so things can circle the hat the way
// TF2 unusuals do.
//
// Cost: soft particles are drawn from small sprites painted once, never from
// a new gradient or shadowBlur per particle, and the shared ticker runs at
// most 30 frames a second, only for effects on screen.

import type { UnusualEffectId } from "./types";

export const BOX = 260;
/** The avatar inside the box, as fractions of the avatar's own size. */
export const AVATAR_IN_BOX = { left: 55, size: 150, top: 80 } as const;

const TAU = Math.PI * 2;
const HEAD = { x: 130, y: 82 };

/** A seeded random, so a still frame is the same on every visit. */
function random(seed: number): () => number {
	let state = seed >>> 0 || 1;
	return () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		return ((state >>> 0) % 100_000) / 100_000;
	};
}

export interface UnusualEffect {
	step(dt: number): void;
	back(ctx: CanvasRenderingContext2D): void;
	front(ctx: CanvasRenderingContext2D): void;
}

// Sprites -------------------------------------------------------------------

const sprites = new Map<string, HTMLCanvasElement>();

/** A soft round blob, painted once per colour. */
function blob(inner: string, mid: string, outer: string): HTMLCanvasElement {
	const key = `${inner}|${mid}|${outer}`;
	const cached = sprites.get(key);
	if (cached) {
		return cached;
	}
	const canvas = document.createElement("canvas");
	canvas.width = 64;
	canvas.height = 64;
	const ctx = canvas.getContext("2d");
	if (ctx) {
		const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
		g.addColorStop(0, inner);
		g.addColorStop(0.45, mid);
		g.addColorStop(1, outer);
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, 64, 64);
	}
	sprites.set(key, canvas);
	return canvas;
}

function drawBlob(
	ctx: CanvasRenderingContext2D,
	sprite: HTMLCanvasElement,
	x: number,
	y: number,
	r: number,
	alpha: number
): void {
	if (alpha <= 0.01 || r <= 0.5) {
		return;
	}
	ctx.globalAlpha = Math.min(1, alpha);
	ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
}

/** The TF2 logo: a disc cut by a cross, with a round hole in the middle. */
function logoSprite(): HTMLCanvasElement {
	const cached = sprites.get("tf-logo");
	if (cached) {
		return cached;
	}
	const canvas = document.createElement("canvas");
	canvas.width = 96;
	canvas.height = 96;
	const ctx = canvas.getContext("2d");
	if (ctx) {
		ctx.translate(48, 48);
		ctx.fillStyle = "#2a1d14";
		ctx.beginPath();
		ctx.arc(0, 0, 46, 0, TAU);
		ctx.fill();
		ctx.fillStyle = "#e8853d";
		ctx.beginPath();
		ctx.arc(0, 0, 40, 0, TAU);
		ctx.fill();
		ctx.fillStyle = "#2a1d14";
		ctx.fillRect(-46, -6, 92, 12);
		ctx.fillRect(-6, -46, 12, 92);
		ctx.beginPath();
		ctx.arc(0, 0, 19, 0, TAU);
		ctx.fill();
		ctx.fillStyle = "rgba(255, 233, 190, 0.35)";
		ctx.beginPath();
		ctx.arc(-6, -10, 30, Math.PI * 1.05, Math.PI * 1.55);
		ctx.lineTo(-6, -10);
		ctx.fill();
	}
	sprites.set("tf-logo", canvas);
	return canvas;
}

// Effects -------------------------------------------------------------------

interface Ember {
	life: number;
	max: number;
	r: number;
	vx: number;
	vy: number;
	x: number;
	y: number;
}

/** Burning Flames: flames licking up both sides of the hat. */
function burningFlames(seed: number): UnusualEffect {
	const rand = random(seed);
	const between = (a: number, b: number) => a + rand() * (b - a);
	const parts: Ember[] = [];
	const hot = blob(
		"rgba(255,236,160,1)",
		"rgba(255,170,60,0.75)",
		"rgba(200,40,0,0)"
	);
	const mid = blob(
		"rgba(255,190,90,1)",
		"rgba(240,110,30,0.7)",
		"rgba(180,30,0,0)"
	);
	const cool = blob(
		"rgba(240,110,40,0.9)",
		"rgba(190,50,10,0.55)",
		"rgba(120,20,0,0)"
	);
	let carry = 0;
	return {
		back(ctx) {
			ctx.globalCompositeOperation = "lighter";
			for (const p of parts) {
				const t = p.life / p.max;
				const sprite = t < 0.35 ? hot : t < 0.7 ? mid : cool;
				drawBlob(ctx, sprite, p.x, p.y, p.r * (1 - t * 0.6), (1 - t) * 0.75);
			}
			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = "source-over";
		},
		front() {
			// Flames burn behind the hat only.
		},
		step(dt) {
			carry += dt * 190;
			for (; carry >= 1; carry -= 1) {
				const side = between(-1, 1);
				parts.push({
					life: 0,
					max: between(0.7, 1.3),
					r: between(14, 28),
					vx: side * between(4, 18),
					vy: between(-95, -55),
					x: HEAD.x + side * 80,
					y: HEAD.y + 12 + Math.abs(side) * between(0, 60),
				});
			}
			for (const p of parts) {
				p.life += dt;
				p.x += p.vx * dt + Math.sin(p.life * 9 + p.r) * 0.4;
				p.y += p.vy * dt;
			}
			while (parts.length > 0 && (parts[0]?.life ?? 0) > (parts[0]?.max ?? 0)) {
				parts.shift();
			}
		},
	};
}

/** Scorching Flames: three fireballs orbiting the hat, trailing fire. */
function scorchingFlames(): UnusualEffect {
	let t = 0;
	const trail: { x: number; y: number; z: number }[][] = [[], [], []];
	const fire = blob(
		"rgba(255,240,170,1)",
		"rgba(255,130,20,0.65)",
		"rgba(180,30,0,0)"
	);
	const at = (k: number, time: number) => {
		const a = time * 2.4 + (k * TAU) / 3;
		return {
			x: HEAD.x + Math.cos(a) * 82,
			y: HEAD.y + 6 + Math.sin(a) * 20,
			z: Math.sin(a),
		};
	};
	const draw = (ctx: CanvasRenderingContext2D, front: boolean) => {
		ctx.globalCompositeOperation = "lighter";
		for (const points of trail) {
			points.forEach((p, i) => {
				if (p.z > 0 !== front) {
					return;
				}
				const s = (i + 1) / points.length;
				drawBlob(ctx, fire, p.x, p.y, 4 + s * 15, 0.95 * s);
			});
		}
		ctx.globalAlpha = 1;
		ctx.globalCompositeOperation = "source-over";
	};
	return {
		back: (ctx) => draw(ctx, false),
		front: (ctx) => draw(ctx, true),
		step(dt) {
			// Trails sample the orbit at a fixed rate, so their length does
			// not change with the frame rate.
			const samples = Math.max(1, Math.round(dt * 60));
			for (let n = samples; n > 0; n--) {
				const time = t + dt - (n - 1) / 60;
				for (let k = 0; k < 3; k++) {
					const points = trail[k];
					if (points) {
						points.push(at(k, time));
						if (points.length > 16) {
							points.shift();
						}
					}
				}
			}
			t += dt;
		},
	};
}

/** Circling TF Logo: TF2 logos orbiting the hat, turning as they go. */
function circlingLogo(): UnusualEffect {
	let t = 0;
	const logo = logoSprite();
	const count = 2;
	const draw = (ctx: CanvasRenderingContext2D, front: boolean) => {
		for (let k = 0; k < count; k++) {
			const a = t * 1.5 + (k * TAU) / count;
			const z = Math.sin(a);
			if (z > 0 !== front) {
				continue;
			}
			const x = HEAD.x + Math.cos(a) * 92;
			const y = HEAD.y - 4 + z * 22;
			const size = 30 + z * 7;
			// The face turns toward us at the front and away at the sides.
			const turn = Math.max(0.18, Math.abs(Math.cos(a * 0.5 + t)));
			ctx.globalAlpha = front ? 1 : 0.8;
			ctx.save();
			ctx.translate(x, y);
			ctx.scale(turn, 1);
			ctx.drawImage(logo, -size / 2, -size / 2, size, size);
			ctx.restore();
		}
		ctx.globalAlpha = 1;
	};
	return {
		back: (ctx) => draw(ctx, false),
		front: (ctx) => draw(ctx, true),
		step(dt) {
			t += dt;
		},
	};
}

/** Sunbeams: warm rays turning slowly behind the hat. */
function sunbeams(): UnusualEffect {
	let t = 0;
	const core = blob(
		"rgba(255,246,200,0.95)",
		"rgba(255,214,120,0.45)",
		"rgba(255,180,60,0)"
	);
	let rayFill: CanvasGradient | null = null;
	const rays = 12;
	return {
		back(ctx) {
			if (!rayFill) {
				rayFill = ctx.createRadialGradient(0, 0, 8, 0, 0, 128);
				rayFill.addColorStop(0, "rgba(255,240,190,0.75)");
				rayFill.addColorStop(0.6, "rgba(255,210,110,0.28)");
				rayFill.addColorStop(1, "rgba(255,190,80,0)");
			}
			const pulse = 0.75 + Math.sin(t * 1.7) * 0.25;
			ctx.save();
			ctx.globalCompositeOperation = "lighter";
			ctx.translate(HEAD.x, HEAD.y + 6);
			ctx.rotate(t * 0.22);
			ctx.fillStyle = rayFill;
			ctx.globalAlpha = pulse;
			for (let k = 0; k < rays; k++) {
				const a = (k * TAU) / rays;
				const wide = k % 2 === 0 ? 0.12 : 0.07;
				ctx.beginPath();
				ctx.moveTo(0, 0);
				ctx.lineTo(Math.cos(a - wide) * 128, Math.sin(a - wide) * 128);
				ctx.lineTo(Math.cos(a + wide) * 128, Math.sin(a + wide) * 128);
				ctx.closePath();
				ctx.fill();
			}
			ctx.restore();
			drawBlob(ctx, core, HEAD.x, HEAD.y + 6, 58, 0.55 + pulse * 0.3);
			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = "source-over";
		},
		front() {
			// Rays stay behind the hat.
		},
		step(dt) {
			t += dt;
		},
	};
}

interface Wisp {
	life: number;
	max: number;
	ph: number;
	w: number;
	x: number;
	y: number;
}

/** Green or Purple Energy: a glow with wisps of energy rising off the hat. */
function energy(
	seed: number,
	colors: { glow: string; glowOuter: string; core: string; halo: string }
): UnusualEffect {
	const rand = random(seed);
	const between = (a: number, b: number) => a + rand() * (b - a);
	const wisps: Wisp[] = [];
	const glow = blob(colors.glow, colors.glowOuter, "rgba(0,0,0,0)");
	let carry = 0;
	let t = 0;
	const path = (ctx: CanvasRenderingContext2D, p: Wisp) => {
		ctx.beginPath();
		for (let i = 0; i < 6; i++) {
			const yy = p.y + i * 6;
			const xx = p.x + Math.sin(p.ph + p.life * 5 + i * 0.7) * 7;
			if (i === 0) {
				ctx.moveTo(xx, yy);
			} else {
				ctx.lineTo(xx, yy);
			}
		}
	};
	return {
		back(ctx) {
			ctx.globalCompositeOperation = "lighter";
			drawBlob(ctx, glow, HEAD.x, HEAD.y, 100, 0.85 + Math.sin(t * 2) * 0.15);
			ctx.lineCap = "round";
			for (const p of wisps) {
				const fade = 1 - p.life / p.max;
				// A wide faint stroke under a thin bright one stands in for
				// shadowBlur, which is slow.
				path(ctx, p);
				ctx.globalAlpha = fade * 0.35;
				ctx.strokeStyle = colors.halo;
				ctx.lineWidth = (p.w + 5) * (1 - (1 - fade) * 0.5);
				ctx.stroke();
				ctx.globalAlpha = fade;
				ctx.strokeStyle = colors.core;
				ctx.lineWidth = (p.w + 1) * (1 - (1 - fade) * 0.5);
				ctx.stroke();
			}
			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = "source-over";
		},
		front() {
			// Energy rises behind the hat.
		},
		step(dt) {
			t += dt;
			carry += dt * 120;
			for (; carry >= 1; carry -= 1) {
				wisps.push({
					life: 0,
					max: between(1, 1.8),
					ph: between(0, TAU),
					w: between(1.5, 3.5),
					x: HEAD.x + between(-85, 85),
					y: HEAD.y + between(0, 120),
				});
			}
			for (const p of wisps) {
				p.life += dt;
				p.y -= 38 * dt;
			}
			while (wisps.length > 0 && (wisps[0]?.life ?? 0) > (wisps[0]?.max ?? 0)) {
				wisps.shift();
			}
		},
	};
}

export function createUnusual(id: UnusualEffectId, seed = 7): UnusualEffect {
	switch (id) {
		case "burning-flames":
			return burningFlames(seed);
		case "scorching-flames":
			return scorchingFlames();
		case "circling-tf-logo":
			return circlingLogo();
		case "sunbeams":
			return sunbeams();
		case "green-energy":
			return energy(seed, {
				core: "rgba(180,255,150,1)",
				glow: "rgba(120,255,140,0.36)",
				glowOuter: "rgba(40,160,60,0.14)",
				halo: "rgba(80,255,90,1)",
			});
		case "purple-energy":
			return energy(seed, {
				core: "rgba(226,190,255,1)",
				glow: "rgba(178,120,255,0.34)",
				glowOuter: "rgba(110,50,170,0.14)",
				halo: "rgba(160,90,255,1)",
			});
		default:
			return sunbeams();
	}
}

// The shared ticker --------------------------------------------------------

type Tick = (dt: number) => void;
const ticks = new Set<Tick>();
let frame = 0;
let last = 0;
const FRAME_MS = 1000 / 30;

function loop(now: number): void {
	frame = requestAnimationFrame(loop);
	const elapsed = now - last;
	if (elapsed < FRAME_MS - 2) {
		return;
	}
	last = now;
	const dt = Math.min(0.1, elapsed / 1000);
	for (const tick of ticks) {
		tick(dt);
	}
}

/** Runs `tick` on the shared 30 fps loop until the returned stop is called. */
export function startTicking(tick: Tick): () => void {
	ticks.add(tick);
	if (frame === 0) {
		last = performance.now();
		frame = requestAnimationFrame(loop);
	}
	return () => {
		ticks.delete(tick);
		if (ticks.size === 0 && frame !== 0) {
			cancelAnimationFrame(frame);
			frame = 0;
		}
	};
}
