// Email kit: parts (an HTML row and its text twin), tones and inline text.

import { C } from "./palette";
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
 * Where a block sits: on a dark menu panel, on the paper dossier, or in a
 * dark inset on the paper (used for quality colours and gold XP, which need
 * a dark ground to read).
 */
export type Tone = "dark" | "paper" | "inset";

interface ToneStyle {
	cls: string;
	label: string;
	muted: string;
	side: number;
	strong: string;
	text: string;
	tile: string;
	tileEdge: string;
}

export const TONES: Record<Tone, ToneStyle> = {
	dark: {
		cls: "px",
		label: C.orange,
		muted: C.muted,
		side: 32,
		strong: C.plateHi,
		text: C.text,
		tile: C.timber,
		tileEdge: C.panelEdge,
	},
	inset: {
		cls: "pi",
		label: C.orange,
		muted: C.muted,
		side: 18,
		strong: C.plateHi,
		text: C.text,
		tile: C.timber,
		tileEdge: C.panelEdge,
	},
	paper: {
		cls: "pp",
		label: C.red,
		muted: C.inkMuted,
		side: 26,
		strong: C.ink,
		text: C.ink,
		tile: C.paperTile,
		tileEdge: C.paperEdge,
	},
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

// ---------- Inline text ----------

/** A run of text: plain, bold, coloured (item quality, gold) or a link. */
export type Inline =
	| string
	| { b: string }
	| { t: string; color: string; bold?: boolean }
	| { t: string; href: string };

export function inline(content: Inline | Inline[], tone: Tone): Part {
	const list = Array.isArray(content) ? content : [content];
	const s = TONES[tone];
	let html = "";
	let text = "";
	for (const piece of list) {
		if (typeof piece === "string") {
			html += esc(piece);
			text += piece;
		} else if ("b" in piece) {
			html += `<strong style="color:${s.strong};font-weight:bold">${esc(piece.b)}</strong>`;
			text += piece.b;
		} else if ("href" in piece) {
			html += `<a href="${esc(piece.href)}" target="_blank" style="color:${tone === "paper" ? C.red : C.orange};text-decoration:underline">${esc(piece.t)}</a>`;
			text += `${piece.t} (${piece.href})`;
		} else {
			html += `<span style="color:${piece.color};${piece.bold === false ? "" : "font-weight:bold;"}">${esc(piece.t)}</span>`;
			text += piece.t;
		}
	}
	return { html, text };
}
