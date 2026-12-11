// The Renown Rosette struck into the top of the gold, drawn on canvases from
// the logo's own outline (shell/rosette-outline.ts), so the stamp needs no
// picture file. Three canvases, each the size of the face it covers:
//
// - `height`: a bump map. Black is the face, white is the raised mark. The
//   mark is a pillow, not a plateau: a crisp edge that rolls up into a soft
//   dome, the way a struck die leaves metal, so light runs over all of it.
// - `shade`: a colour map. Near white, with a dark line in the stamp's crease
//   (it keeps the mark readable when the bar is small) and faint warm blooms
//   where the cast metal cooled unevenly, like TF2's Australium bar.
// - `finish`: a roughness map (green). A mint finish: the face is polished,
//   the raised mark is frosted, so the mark shows as a matt shape on mirror
//   gold from any angle, even when the light sits flat on it.
//
// The blooms come from a fixed seed, so every bar and every still match.

import {
	ROSETTE_BODY,
	ROSETTE_BOX,
	ROSETTE_STAR,
} from "../shell/rosette-outline";

/** How the mark sits on the face. Designer's dials. */
export const STAMP_LOOK = {
	/** The blooms in the cast metal: how many, and how dark (0 to 1). */
	bloomCount: 26,
	bloomDark: 0.07,
	/** The crease line: its width and darkness (0 to 1). */
	creaseDark: 0.55,
	creaseWidth: 5,
	/** The dome over the mark and the crisp edge, in px per 256 of height. */
	domeBlur: 12,
	edgeBlur: 1.6,
	/** The mark's height as a share of the face's short side. */
	fill: 0.8,
	/** Roughness, 0 mirror to 1 matt: the frosted mark, the polished face
	 * and how much the face's polish wanders. */
	frost: 0.5,
	polish: 0.17,
	polishWander: 0.06,
} as const;

export interface StampCanvases {
	finish: HTMLCanvasElement;
	height: HTMLCanvasElement;
	shade: HTMLCanvasElement;
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	return canvas;
}

/** A small fixed-seed random, so the blooms land the same every time. */
function seeded(seed: number): () => number {
	// Park and Miller's minimal standard generator: whole numbers only, well
	// inside what a double holds exactly.
	const modulus = 2_147_483_647;
	let state = seed % modulus;
	return () => {
		state = (state * 16_807) % modulus;
		return (state - 1) / (modulus - 1);
	};
}

function markPath(): Path2D {
	return new Path2D(`${ROSETTE_BODY} ${ROSETTE_STAR}`);
}

/** Moves the drawing so the mark is centred on the face at its set size. */
function placeMark(ctx: CanvasRenderingContext2D, w: number, h: number) {
	const [x, y, bw, bh] = ROSETTE_BOX;
	const scale = (Math.min(w, h) * STAMP_LOOK.fill) / bh;
	ctx.translate(w / 2, h / 2);
	ctx.scale(scale, scale);
	ctx.translate(-(x + bw / 2), -(y + bh / 2));
}

function markScale(w: number, h: number): number {
	return (Math.min(w, h) * STAMP_LOOK.fill) / ROSETTE_BOX[3];
}

/** Soft round blooms over the whole face, `tone` at `alpha` at their heart. */
function blooms(
	ctx: CanvasRenderingContext2D,
	w: number,
	h: number,
	tone: string,
	alpha: number
) {
	const random = seeded(1211);
	for (let i = 0; i < STAMP_LOOK.bloomCount; i += 1) {
		const x = random() * w;
		const y = random() * h;
		const r = h * (0.25 + random() * 0.55);
		const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
		glow.addColorStop(0, `rgba(${tone}, ${alpha * (0.4 + random() * 0.6)})`);
		glow.addColorStop(1, `rgba(${tone}, 0)`);
		ctx.fillStyle = glow;
		ctx.fillRect(0, 0, w, h);
	}
}

/** The dome: a blurred mark kept inside the mark's own outline. */
function domeOf(w: number, h: number): HTMLCanvasElement {
	const dome = canvasOf(w, h);
	const d = dome.getContext("2d");
	if (!d) {
		return dome;
	}
	const mark = markPath();
	d.save();
	d.filter = `blur(${STAMP_LOOK.domeBlur * (h / 256)}px)`;
	placeMark(d, w, h);
	d.fillStyle = "#fff";
	d.fill(mark);
	d.restore();
	d.globalCompositeOperation = "destination-in";
	placeMark(d, w, h);
	d.fill(mark);
	return dome;
}

/** The bump: a crisp-edged mark that domes up towards its middle. */
function drawHeight(ctx: CanvasRenderingContext2D, w: number, h: number) {
	ctx.fillStyle = "#000";
	ctx.fillRect(0, 0, w, h);
	ctx.save();
	ctx.filter = `blur(${STAMP_LOOK.edgeBlur * (h / 256)}px)`;
	placeMark(ctx, w, h);
	ctx.fillStyle = "#9a9a9a";
	ctx.fill(markPath());
	ctx.restore();
	ctx.save();
	ctx.globalAlpha = 0.4;
	ctx.globalCompositeOperation = "lighter";
	ctx.drawImage(domeOf(w, h), 0, 0);
	ctx.restore();
}

/** The colour: the crease round the mark and the blooms in the metal. */
function drawShade(ctx: CanvasRenderingContext2D, w: number, h: number) {
	const unit = h / 256;
	ctx.fillStyle = "#fff";
	ctx.fillRect(0, 0, w, h);
	blooms(ctx, w, h, "150, 80, 10", STAMP_LOOK.bloomDark);
	ctx.save();
	ctx.filter = `blur(${STAMP_LOOK.creaseWidth * unit * 0.4}px)`;
	placeMark(ctx, w, h);
	ctx.strokeStyle = `rgba(48, 24, 0, ${STAMP_LOOK.creaseDark})`;
	ctx.lineWidth = (STAMP_LOOK.creaseWidth * unit) / markScale(w, h);
	ctx.stroke(markPath());
	ctx.restore();
}

/** The finish: a polished face whose shine wanders a little, a frosted mark. */
function drawFinish(ctx: CanvasRenderingContext2D, w: number, h: number) {
	const level = (rough: number) => Math.round(rough * 255);
	const polish = level(STAMP_LOOK.polish);
	ctx.fillStyle = `rgb(${polish}, ${polish}, ${polish})`;
	ctx.fillRect(0, 0, w, h);
	const wander = STAMP_LOOK.polishWander / (1 - STAMP_LOOK.polish);
	blooms(ctx, w, h, "255, 255, 255", wander);
	ctx.save();
	ctx.filter = `blur(${h / 256}px)`;
	placeMark(ctx, w, h);
	const frost = level(STAMP_LOOK.frost);
	ctx.fillStyle = `rgb(${frost}, ${frost}, ${frost})`;
	ctx.fill(markPath());
	ctx.restore();
}

/**
 * Draws the stamp for a face `width` by `height` pixels (the face's own
 * proportions, so the mark is not stretched on the gold).
 */
export function drawStamp(width: number, height: number): StampCanvases {
	const bump = canvasOf(width, height);
	const shade = canvasOf(width, height);
	const finish = canvasOf(width, height);
	const b = bump.getContext("2d");
	const s = shade.getContext("2d");
	const f = finish.getContext("2d");
	if (b && s && f) {
		drawHeight(b, width, height);
		drawShade(s, width, height);
		drawFinish(f, width, height);
	}
	return { finish, height: bump, shade };
}
