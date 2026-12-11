// Email kit: the ledger, a list of rows in a soft box. A name (and a small
// line under it) on the left, a value on the right, hairlines between, and
// optional totals at the bottom. Receipts, XP ways, gifts and honours use it.
// Also the link box: a raw link in a box, easy to copy and share.

import { C, FONT_BODY, FONT_HEAD, FONT_LABEL } from "./palette";
import { type Inline, inline, type Part, row, type Tone } from "./parts";
import { esc } from "./text";

export interface LedgerRow {
	/** A small line under the name. */
	detail?: Inline | Inline[];
	/** The name, often in a quality colour. */
	main: Inline | Inline[];
	/** The right-hand value: a price, "+50 XP". */
	value?: Inline | Inline[];
}

export interface LedgerTotal {
	label: string;
	value: string;
}

export function ledger(
	rows: LedgerRow[],
	tone: Tone,
	opts: { bottom?: number; totals?: LedgerTotal[] } = {}
): Part {
	const totals = opts.totals ?? [];
	const lines = rows.map((r, i) => {
		const main = inline(r.main, tone);
		const detail = r.detail ? inline(r.detail, tone) : null;
		const value = r.value ? inline(r.value, tone) : null;
		const last = i === rows.length - 1 && totals.length === 0;
		const edge = last ? "" : `border-bottom:1px solid ${C.line};`;
		const html = `<tr><td valign="top" class="bd" style="${edge}padding:13px 10px 12px 18px;font-family:${FONT_BODY};font-size:14px;line-height:20px"><div class="t-head" style="color:${C.head}">${main.html}</div>${detail ? `<div class="t-muted" style="margin-top:2px;font-size:12px;line-height:18px;color:${C.muted}">${detail.html}</div>` : ""}</td><td align="right" valign="top" class="t-head bd nw" style="${edge}padding:13px 18px 12px 0;font-family:${FONT_HEAD};font-size:17px;line-height:20px;font-weight:bold;color:${C.head};white-space:nowrap">${value ? value.html : ""}</td></tr>`;
		const text = `${main.text}${detail ? ` (${detail.text})` : ""}${value ? `: ${value.text}` : ""}`;
		return { html, text };
	});
	const totalRows = totals.map((t, i) => {
		const top = i === 0 ? `border-top:2px solid ${C.line};` : "";
		const pad = i === totals.length - 1 ? 14 : 4;
		return `<tr><td valign="middle" class="t-muted bd" style="${top}padding:12px 10px ${pad}px 18px;font-family:${FONT_LABEL};font-size:12px;line-height:16px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.muted}">${esc(t.label)}</td><td align="right" valign="middle" class="t-head bd nw" style="${top}padding:12px 18px ${pad}px 0;font-family:${FONT_HEAD};font-size:21px;line-height:24px;font-weight:bold;color:${C.head};white-space:nowrap">${esc(t.value)}</td></tr>`;
	});
	const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg-box" bgcolor="${C.box}" style="background-color:${C.box};border:1px solid ${C.line};border-radius:8px">${lines.map((l) => l.html).join("")}${totalRows.join("")}</table>`;
	return {
		html: row(tone, table, 0, opts.bottom ?? 20),
		text: [
			...lines.map((l) => `- ${l.text}`),
			...totals.map((t) => `${t.label}: ${t.value}`),
		].join("\n"),
	};
}

/** A link shown in full in a soft box, for links meant to be copied. */
export function linkBox(
	url: string,
	tone: Tone,
	opts: { bottom?: number } = {}
): Part {
	const inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg-box" bgcolor="${C.box}" style="background-color:${C.box};border:1px solid ${C.line};border-radius:8px"><tr><td style="padding:14px 18px;font-family:${FONT_BODY};font-size:14px;line-height:21px;word-break:break-all;overflow-wrap:anywhere"><a href="${esc(url)}" target="_blank" class="lnk" style="color:${C.link};font-weight:bold;text-decoration:none">${esc(url)}</a></td></tr></table>`;
	return { html: row(tone, inner, 0, opts.bottom ?? 12), text: url };
}
