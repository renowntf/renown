// Email kit: parts (an HTML row and its text twin), tones and inline text.

import { C, tint } from "./palette";
import { esc } from "./text";

// ---------- Parts: an HTML row and its text twin ----------

export interface Part {
	html: string;
	text: string;
}

type Maybe<T> = T | null | undefined | false;

export function parts(list: Maybe<Part>[]): Part {
	const kept = list.filter((p): p is Part => Boolean(p));
	return {
		html: kept.map((p) => p.html).join(""),
		text: kept
			.map((p) => p.text)
			.filter((t) => t.length > 0)
			.join("\n\n"),
	};
}

/**
 * Where a block sits. "dark" and "paper" are the letter itself (the names
 * stay from the old dossier look, so templates did not have to change);
 * "inset" is inside a soft box on the letter, with tighter sides.
 */
export type Tone = "dark" | "paper" | "inset";

interface ToneStyle {
	/** Padding class that tightens on phones. */
	cls: string;
	/** Small label colour. */
	label: string;
	muted: string;
	side: number;
	strong: string;
	text: string;
	tile: string;
	tileEdge: string;
}

const LETTER: ToneStyle = {
	cls: "px",
	label: C.link,
	muted: C.muted,
	side: 40,
	strong: C.head,
	text: C.ink,
	tile: C.box,
	tileEdge: C.line,
};

export const TONES: Record<Tone, ToneStyle> = {
	dark: LETTER,
	inset: { ...LETTER, cls: "pi", side: 20, tile: C.card },
	paper: LETTER,
};

export function toneStyle(tone: Tone): ToneStyle {
	return TONES[tone];
}

export function row(
	tone: Tone,
	inner: string,
	top = 0,
	bottom = 16,
	align = "left"
): string {
	const t = TONES[tone];
	return `<tr><td class="${t.cls}" align="${align}" style="padding:${top}px ${t.side}px ${bottom}px ${t.side}px;text-align:${align}">${inner}</td></tr>`;
}

/** A coloured span: game colours get their letter twin and a dark class. */
export function colour(
	textValue: string,
	color: string,
	opts: { bold?: boolean } = {}
): string {
	const t = tint(color);
	const cls = t.cls ? ` class="${t.cls}"` : "";
	return `<span${cls} style="color:${t.color};${opts.bold === false ? "" : "font-weight:bold;"}">${esc(textValue)}</span>`;
}

/** A link in the letter's link colour. */
export function anchor(href: string, label: string, bold = false): string {
	return `<a href="${esc(href)}" target="_blank" class="lnk" style="color:${C.link};text-decoration:underline${bold ? ";font-weight:bold" : ""}">${esc(label)}</a>`;
}

// ---------- Inline text ----------

/** A run of text: plain, bold, coloured (item quality, gold) or a link. */
export type Inline =
	| string
	| { b: string }
	| { t: string; color: string; bold?: boolean }
	| { t: string; href: string };

export function inline(content: Inline | Inline[], _tone: Tone): Part {
	const list = Array.isArray(content) ? content : [content];
	let html = "";
	let text = "";
	for (const piece of list) {
		if (typeof piece === "string") {
			html += esc(piece);
			text += piece;
		} else if ("b" in piece) {
			html += `<strong class="t-head" style="color:${C.head};font-weight:bold">${esc(piece.b)}</strong>`;
			text += piece.b;
		} else if ("href" in piece) {
			html += anchor(piece.href, piece.t);
			text += `${piece.t} (${piece.href})`;
		} else {
			html += colour(piece.t, piece.color, { bold: piece.bold });
			text += piece.t;
		}
	}
	return { html, text };
}
