// How the Mann Up loot effects (mannup-fx.ts) draw: a particle's shape and
// the way each kind paints itself on the 2D canvas, a comic word, a glow,
// smoke, a splinter, an ember or a spark with its trail.

type Kind = "chunk" | "ember" | "glow" | "smoke" | "spark" | "word";

export interface Particle {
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

/** A soft round puff: a glow, or a cloud of smoke. */
function puff(
	ctx: CanvasRenderingContext2D,
	p: Particle,
	size: number,
	alpha: number,
	edge: string
) {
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
function drawWord(ctx: CanvasRenderingContext2D, p: Particle, t: number) {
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
function drawSpark(
	ctx: CanvasRenderingContext2D,
	p: Particle,
	t: number,
	size: number
) {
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

/** One particle on the canvas, as its kind draws. */
export function drawParticle(ctx: CanvasRenderingContext2D, p: Particle) {
	const t = p.age / p.life;
	const size = p.size * (1 + (p.grow - 1) * t);
	// A particle from an element that has left the page has no place.
	if (!(Number.isFinite(p.x + p.y + size) && size > 0)) {
		return;
	}
	ctx.globalCompositeOperation = p.add ? "lighter" : "source-over";
	switch (p.kind) {
		case "word":
			drawWord(ctx, p, t);
			return;
		case "glow":
			puff(ctx, p, size, (1 - t) ** 1.5, "rgba(0,0,0,0)");
			return;
		case "smoke":
			puff(
				ctx,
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
			drawSpark(ctx, p, t, size);
	}
}
