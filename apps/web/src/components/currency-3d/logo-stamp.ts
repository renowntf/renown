// The Renown Rosette stamped into the top of the gold, drawn on canvases from
// the logo's own outline (shell/rosette-outline.ts), so the stamp needs no
// picture file. Two canvases, both the size of the face they cover:
//
// - `height`: a bump map. Black is the face, white is the raised mark, with a
//   soft edge so the light rolls over the rim of the stamp.
// - `shade`: a colour map, white everywhere but a dark line round the mark,
//   the dirt that sits in a stamp's crease. It keeps the mark readable when
//   the bar is small.

import {
	ROSETTE_BODY,
	ROSETTE_BOX,
	ROSETTE_STAR,
} from "../shell/rosette-outline";

/** How the mark sits on the face. Designer's dials. */
export const STAMP_LOOK = {
	creaseDark: 0.5,
	/** The crease line: its width and darkness (0 to 1). */
	creaseWidth: 7,
	/** The soft edge of the raised mark, in canvas pixels per 256 of height. */
	edgeBlur: 3,
	/** The mark's height as a share of the face's short side. */
	fill: 0.74,
	/** A thin raised border round the face, like a mould's lip (0 = none). */
	lipInset: 0.07,
	lipWidth: 5,
} as const;

export interface StampCanvases {
	height: HTMLCanvasElement;
	shade: HTMLCanvasElement;
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	return canvas;
}

/** Moves the drawing so the mark is centred on the face at its set size. */
function placeMark(ctx: CanvasRenderingContext2D, w: number, h: number) {
	const [x, y, bw, bh] = ROSETTE_BOX;
	const scale = (Math.min(w, h) * STAMP_LOOK.fill) / bh;
	ctx.translate(w / 2, h / 2);
	ctx.scale(scale, scale);
	ctx.translate(-(x + bw / 2), -(y + bh / 2));
}

/** The lip round the face: a rounded rectangle just inside its edge. */
function traceLip(ctx: CanvasRenderingContext2D, w: number, h: number) {
	const inset = Math.min(w, h) * STAMP_LOOK.lipInset;
	ctx.beginPath();
	ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, inset);
}

/**
 * Draws the stamp for a face `width` by `height` pixels (the face's own
 * proportions, so the mark is not stretched on the gold).
 */
export function drawStamp(width: number, height: number): StampCanvases {
	const mark = new Path2D(`${ROSETTE_BODY} ${ROSETTE_STAR}`);
	const unit = height / 256;

	const bump = canvasOf(width, height);
	const b = bump.getContext("2d");
	const shade = canvasOf(width, height);
	const s = shade.getContext("2d");
	if (!(b && s)) {
		return { height: bump, shade };
	}

	b.fillStyle = "#000";
	b.fillRect(0, 0, width, height);
	b.filter = `blur(${STAMP_LOOK.edgeBlur * unit}px)`;
	if (STAMP_LOOK.lipWidth > 0) {
		b.strokeStyle = "#8a8a8a";
		b.lineWidth = STAMP_LOOK.lipWidth * unit;
		traceLip(b, width, height);
		b.stroke();
	}
	b.save();
	placeMark(b, width, height);
	b.fillStyle = "#fff";
	b.fill(mark);
	b.restore();

	s.fillStyle = "#fff";
	s.fillRect(0, 0, width, height);
	s.filter = `blur(${STAMP_LOOK.creaseWidth * unit * 0.5}px)`;
	s.save();
	placeMark(s, width, height);
	const markScale =
		(Math.min(width, height) * STAMP_LOOK.fill) / ROSETTE_BOX[3];
	s.strokeStyle = `rgba(40, 22, 0, ${STAMP_LOOK.creaseDark})`;
	s.lineWidth = (STAMP_LOOK.creaseWidth * unit) / markScale;
	s.stroke(mark);
	s.restore();

	return { height: bump, shade };
}
