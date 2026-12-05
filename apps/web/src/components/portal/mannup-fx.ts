// The effects of TF2's Mann Up loot screen, drawn on one 2D canvas over the
// loot panel (run-debrief-mannup.tsx). Each is rebuilt from the game's own
// particle systems in particles/mvm.pcf, with the comic words from its
// materials/effects/mvm_pow_*:
//
// - pow: one comic word (BAM!, CRACK!, ...) pops over a common crate.
// - explosion (mvm_loot_explosion): a core flash, a yellow flash, smoke,
//   wooden debris and embers, as a crate bursts.
// - fuse (mvm_pow_fuse_movement): sparks and dark smoke run down the crate's
//   fuse while a rare crate counts down.
// - fireworkMid (mvm_pow_gold_seq_firework_mid): gold sparkler trails and
//   splinters as a rare item comes out.
// - goldSeq (mvm_pow_gold_seq): comic words one after another, splinters and
//   a sparkler fountain while an ultra rare crate builds up.
//
// Positions are taken from the element each effect is for, so the canvas
// only needs to cover the panel. Nothing is drawn with reduced motion.

const POW_WORDS = [
	"bam",
	"boing",
	"crack",
	"crash",
	"crit",
	"poof",
	"pow",
	"punch",
	"smash",
	"banana",
	"boot",
	"loot",
	"mmph",
	"caber",
] as const;

type PowWord = (typeof POW_WORDS)[number];

const POW_URL = (word: PowWord) => `/assets/tf2/mannup/pow-${word}.webp`;

/** A comic word pops in past full size, then settles. */
function popScale(t: number): number {
	if (t < 0.1) {
		return 0.3 + (1.18 - 0.3) * (t / 0.1);
	}
	if (t < 0.2) {
		return 1.18 - 0.18 * ((t - 0.1) / 0.1);
	}
	return 1;
}

/** TF2's gold: the firework and sparkler colours. */
const GOLD = ["#ffe58a", "#ffc94a", "#ffb02e", "#fff3c4"] as const;
/** The crate's wood and its iron bands, for the debris. */
const WOOD = ["#8a6a45", "#6e5236", "#a7865c", "#4d3a28", "#5b5f63"] as const;

type Kind = "chunk" | "ember" | "glow" | "smoke" | "spark" | "word";

interface Particle {
	/** Additive light, or plain paint. */
	add: boolean;
	age: number;
	color: string;
	/** Air drag: the speed falls by e^-drag each second. */
	drag: number;
	gravity: number;
	/** Growth: the size at the end of its life, times its start size. */
	grow: number;
	image?: HTMLImageElement;
	kind: Kind;
	life: number;
	size: number;
	spin: number;
	/** The last positions, for a spark's trail. */
	trail?: [number, number][];
	turn: number;
	vx: number;
	vy: number;
	x: number;
	y: number;
}

export interface LootFx {
	dispose: () => void;
	explosion: (el: Element, scale?: number) => void;
	fireworkMid: (el: Element) => void;
	fuse: (el: Element, seconds: number) => void;
	goldSeq: (el: Element, seconds: number) => void;
	pow: (el: Element, word?: PowWord) => void;
}

function random(min: number, max: number) {
	return min + Math.random() * (max - min);
}

function pick<T>(list: readonly T[]): T {
	return list[Math.floor(Math.random() * list.length)] as T;
}

/** Effects for the loot panel; null with reduced motion or no 2D canvas. */
export function createLootFx(canvas: HTMLCanvasElement): LootFx | null {
	const context = canvas.getContext("2d");
	if (
		!context ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		return null;
	}
	const ctx = context;
	const particles: Particle[] = [];
	const timers = new Set<number>();
	const images = new Map<PowWord, HTMLImageElement>();
	let frame = 0;
	let last = 0;

	function image(word: PowWord): HTMLImageElement {
		let found = images.get(word);
		if (!found) {
			found = new Image();
			found.decoding = "async";
			found.src = POW_URL(word);
			images.set(word, found);
		}
		return found;
	}
	// The words are small; load them before the first crate opens.
	for (const word of POW_WORDS) {
		image(word);
	}

	/** Where an element sits on the canvas, in CSS pixels. */
	function spot(el: Element) {
		const box = el.getBoundingClientRect();
		const area = canvas.getBoundingClientRect();
		return {
			h: box.height,
			w: box.width,
			x: box.left - area.left + box.width / 2,
			y: box.top - area.top + box.height / 2,
		};
	}

	function resize() {
		const ratio = Math.min(window.devicePixelRatio || 1, 2);
		const width = Math.round(canvas.clientWidth * ratio);
		const height = Math.round(canvas.clientHeight * ratio);
		if (canvas.width !== width || canvas.height !== height) {
			canvas.width = width;
			canvas.height = height;
		}
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
	}

	function add(
		particle: Partial<Particle> & Pick<Particle, "kind" | "x" | "y">
	) {
		particles.push({
			add: false,
			age: 0,
			color: "#fff",
			drag: 0,
			gravity: 0,
			grow: 1,
			life: 1,
			size: 4,
			spin: 0,
			turn: 0,
			vx: 0,
			vy: 0,
			...particle,
		});
		if (!frame) {
			last = performance.now();
			frame = requestAnimationFrame(tick);
		}
	}

	function later(ms: number, run: () => void) {
		const id = window.setTimeout(() => {
			timers.delete(id);
			run();
		}, ms);
		timers.add(id);
	}

	/** A soft round puff: a glow, or a cloud of smoke. */
	function puff(p: Particle, size: number, alpha: number, edge: string) {
		const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, size);
		gradient.addColorStop(0, p.color);
		gradient.addColorStop(1, edge);
		ctx.globalAlpha = Math.max(0, alpha);
		ctx.fillStyle = gradient;
		ctx.beginPath();
		ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
		ctx.fill();
	}

	/** A comic word pops in past full size, settles, holds, then fades. */
	function drawWord(p: Particle, t: number) {
		const img = p.image;
		if (!img?.complete || img.naturalWidth === 0) {
			return;
		}
		ctx.save();
		ctx.globalAlpha = t > 0.7 ? Math.max(0, 1 - (t - 0.7) / 0.3) : 1;
		ctx.translate(p.x, p.y);
		ctx.rotate(p.turn);
		const side = p.size * popScale(t);
		ctx.drawImage(img, -side / 2, -side / 2, side, side);
		ctx.restore();
	}

	/** A spark: a bright line along its last few positions. */
	function drawSpark(p: Particle, t: number, size: number) {
		const trail = p.trail ?? [];
		const [first] = trail;
		if (!first || trail.length < 2) {
			return;
		}
		ctx.globalAlpha = Math.max(0, 1 - t);
		ctx.strokeStyle = p.color;
		ctx.lineWidth = size;
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(first[0], first[1]);
		for (const [x, y] of trail) {
			ctx.lineTo(x, y);
		}
		ctx.stroke();
	}

	function draw(p: Particle) {
		const t = p.age / p.life;
		const size = p.size * (1 + (p.grow - 1) * t);
		// A particle from an element that has left the page has no place.
		if (!(Number.isFinite(p.x + p.y + size) && size > 0)) {
			return;
		}
		ctx.globalCompositeOperation = p.add ? "lighter" : "source-over";
		switch (p.kind) {
			case "word":
				drawWord(p, t);
				return;
			case "glow":
				puff(p, size, (1 - t) ** 1.5, "rgba(0,0,0,0)");
				return;
			case "smoke":
				puff(
					p,
					size,
					0.55 * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85),
					"rgba(60,53,46,0)"
				);
				return;
			case "chunk":
				ctx.save();
				ctx.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
				ctx.translate(p.x, p.y);
				ctx.rotate(p.turn);
				ctx.fillStyle = p.color;
				ctx.fillRect(-size, -size * 0.35, size * 2, size * 0.7);
				ctx.restore();
				return;
			case "ember":
				ctx.globalAlpha = (1 - t) * (0.6 + 0.4 * Math.sin(p.age * 40 + p.x));
				ctx.fillStyle = p.color;
				ctx.beginPath();
				ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
				ctx.fill();
				return;
			default:
				drawSpark(p, t, size);
		}
	}

	function tick(now: number) {
		frame = 0;
		const dt = Math.min(0.05, (now - last) / 1000);
		last = now;
		resize();
		ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
		for (let index = particles.length - 1; index >= 0; index -= 1) {
			const p = particles[index];
			if (!p) {
				continue;
			}
			p.age += dt;
			if (p.age >= p.life) {
				particles.splice(index, 1);
				continue;
			}
			const keep = Math.exp(-p.drag * dt);
			p.vx *= keep;
			p.vy = p.vy * keep + p.gravity * dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.turn += p.spin * dt;
			if (p.kind === "spark") {
				p.trail = [...(p.trail ?? []), [p.x, p.y]].slice(-6) as [
					number,
					number,
				][];
			}
		}
		for (const p of particles) {
			draw(p);
		}
		ctx.globalAlpha = 1;
		ctx.globalCompositeOperation = "source-over";
		if (particles.length > 0) {
			frame = requestAnimationFrame(tick);
		}
	}

	function popWord(x: number, y: number, size: number, choice?: PowWord) {
		add({
			image: image(choice ?? pick(POW_WORDS)),
			kind: "word",
			life: 0.85,
			size,
			turn: random(-0.28, 0.28),
			vy: -26,
			x: x + random(-6, 6),
			y: y + random(-6, 4),
		});
	}

	function splinters(x: number, y: number, count: number, speed: number) {
		for (let i = 0; i < count; i += 1) {
			const angle = random(-Math.PI, 0);
			const v = random(0.4, 1) * speed;
			add({
				color: pick(WOOD),
				drag: 0.6,
				gravity: 520,
				kind: "chunk",
				life: random(0.6, 1.1),
				size: random(2.5, 5),
				spin: random(-14, 14),
				turn: random(0, Math.PI),
				vx: Math.cos(angle) * v,
				vy: Math.sin(angle) * v,
				x,
				y,
			});
		}
	}

	function sparks(
		x: number,
		y: number,
		count: number,
		speed: number,
		spread: [number, number] = [-Math.PI, Math.PI]
	) {
		for (let i = 0; i < count; i += 1) {
			const angle = random(spread[0], spread[1]);
			const v = random(0.35, 1) * speed;
			add({
				add: true,
				color: pick(GOLD),
				drag: 1.4,
				gravity: 260,
				kind: "spark",
				life: random(0.5, 1.1),
				size: random(1.4, 2.8),
				trail: [[x, y]],
				vx: Math.cos(angle) * v,
				vy: Math.sin(angle) * v,
				x,
				y,
			});
		}
	}

	return {
		dispose() {
			cancelAnimationFrame(frame);
			frame = 0;
			for (const id of timers) {
				window.clearTimeout(id);
			}
			timers.clear();
			particles.length = 0;
		},
		explosion(el, scale = 1) {
			const { h, w, x, y } = spot(el);
			const r = Math.max(w, h) * 0.5 * scale;
			// mvm_loot_coreflash and mvm_loot_flash1.
			add({
				add: true,
				color: "rgba(255,250,235,0.95)",
				grow: 2.2,
				kind: "glow",
				life: 0.28,
				size: r * 0.8,
				x,
				y,
			});
			add({
				add: true,
				color: "rgba(255,200,90,0.8)",
				grow: 1.6,
				kind: "glow",
				life: 0.45,
				size: r * 1.1,
				x,
				y,
			});
			// mvm_loot_smoke and the dust.
			for (let i = 0; i < 8; i += 1) {
				const angle = random(0, Math.PI * 2);
				add({
					color: pick([
						"rgba(150,138,122,0.9)",
						"rgba(110,100,90,0.9)",
						"rgba(185,172,150,0.85)",
					]),
					drag: 2.4,
					grow: 2.4,
					kind: "smoke",
					life: random(0.7, 1.2),
					size: r * random(0.3, 0.5),
					vx: Math.cos(angle) * r * 1.8,
					vy: Math.sin(angle) * r * 1.4 - r * 0.6,
					x,
					y,
				});
			}
			// mvm_loot_debris: the crate's wood and bands.
			splinters(x, y, Math.round(16 * scale), r * 9);
			// mvm_loot_floatember and mvm_loot_flyember.
			for (let i = 0; i < 12; i += 1) {
				const angle = random(0, Math.PI * 2);
				const fast = i % 2 === 0;
				add({
					add: true,
					color: pick(["#ffb347", "#ff8a2a", "#ffd27a"]),
					drag: fast ? 1.2 : 2,
					gravity: fast ? 60 : -40,
					kind: "ember",
					life: random(0.5, 1.2),
					size: random(1, 2.2),
					vx: Math.cos(angle) * r * (fast ? 7 : 2),
					vy: Math.sin(angle) * r * (fast ? 7 : 2),
					x,
					y,
				});
			}
		},
		fireworkMid(el) {
			const { h, w, x, y } = spot(el);
			const r = Math.max(w, h) * 0.5;
			add({
				add: true,
				color: "rgba(255,226,140,0.95)",
				grow: 2.6,
				kind: "glow",
				life: 0.5,
				size: r,
				x,
				y,
			});
			sparks(x, y, 70, r * 11);
			splinters(x, y, 10, r * 8);
		},
		fuse(el, seconds) {
			const { h, w, x, y } = spot(el);
			// The fuse burns from its tip, above the crate, down into it.
			const from = { x: x + w * 0.12, y: y - h * 0.48 };
			const to = { x: x + w * 0.02, y: y - h * 0.12 };
			const steps = Math.round(seconds * 30);
			for (let i = 0; i < steps; i += 1) {
				later((i / 30) * 1000, () => {
					const t = i / steps;
					const fx = from.x + (to.x - from.x) * t;
					const fy = from.y + (to.y - from.y) * t;
					// The burning tip, and the sparks it throws.
					add({
						add: true,
						color: "rgba(255,214,120,0.9)",
						grow: 1.4,
						kind: "glow",
						life: 0.12,
						size: w * 0.14,
						x: fx,
						y: fy,
					});
					sparks(fx, fy, 4, w * 3.2, [-Math.PI * 0.95, -Math.PI * 0.05]);
					if (i % 3 === 0) {
						add({
							color: "rgba(70,62,56,0.9)",
							drag: 1.5,
							grow: 2.2,
							kind: "smoke",
							life: random(0.6, 1),
							size: w * 0.08,
							vx: random(-10, 10),
							vy: random(-40, -20),
							x: fx,
							y: fy,
						});
					}
				});
			}
		},
		goldSeq(el, seconds) {
			const { h, w, x, y } = spot(el);
			const words: PowWord[] = ["boing", "boot", "crash", "crit"];
			const gap = (seconds * 1000) / (words.length + 1);
			words.forEach((choice, index) => {
				later(index * gap, () => {
					const side = index % 2 === 0 ? -1 : 1;
					popWord(x + side * w * 0.35, y - h * 0.55, w * 1.25, choice);
					splinters(x, y - h * 0.2, 6, w * 4);
				});
			});
			// mvm_pow_fireworks_sparkler: a gold fountain from the crate.
			const fountain = Math.round(seconds * 20);
			for (let i = 0; i < fountain; i += 1) {
				later(400 + (i / 20) * 1000, () => {
					sparks(x, y - h * 0.3, 3, w * 4.2, [-Math.PI * 0.8, -Math.PI * 0.2]);
				});
			}
		},
		pow(el, choice) {
			const { h, w, x, y } = spot(el);
			popWord(x, y - h * 0.15, Math.max(w, h) * 1.35, choice);
		},
	};
}
