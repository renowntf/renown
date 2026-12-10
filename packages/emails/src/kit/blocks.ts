// Email kit: the blocks and containers a template is built from.

import { C, FONT_BODY, FONT_HEAD } from "./palette";
import { type Inline, inline, type Part, row, type Tone, TONES } from "./parts";
import { esc } from "./text";

// ---------- Blocks ----------

/** The big title on a dark panel, with an orange kicker above it. */
export function hero(opts: {
	kicker: string;
	title: string;
	sub?: Inline | Inline[];
}): Part {
	const sub = opts.sub ? inline(opts.sub, "dark") : null;
	const html = row(
		"dark",
		`<div style="font-family:${FONT_BODY};font-size:11px;line-height:16px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.orange}">${esc(opts.kicker)}</div>` +
			`<h1 class="h h1" style="margin:6px 0 0 0;font-family:${FONT_HEAD};font-size:40px;line-height:42px;font-weight:bold;letter-spacing:0.5px;text-transform:uppercase;color:${C.plateHi}">${esc(opts.title)}</h1>` +
			(sub
				? `<p style="margin:12px 0 0 0;font-family:${FONT_BODY};font-size:15px;line-height:23px;color:${C.text}">${sub.html}</p>`
				: ""),
		30,
		22
	);
	return {
		html,
		text: [opts.title.toUpperCase(), opts.kicker, sub?.text]
			.filter(Boolean)
			.join("\n"),
	};
}

export function para(
	content: Inline | Inline[],
	tone: Tone,
	opts: {
		size?: number;
		muted?: boolean;
		bottom?: number;
		top?: number;
		align?: "left" | "center";
		/** Let long words (a raw link) wrap anywhere on narrow screens. */
		breakAnywhere?: boolean;
	} = {}
): Part {
	const s = TONES[tone];
	const body = inline(content, tone);
	const wrap = opts.breakAnywhere
		? ";word-break:break-all;overflow-wrap:anywhere"
		: "";
	const size = opts.size ?? 14;
	const html = row(
		tone,
		`<p style="margin:0;font-family:${FONT_BODY};font-size:${size}px;line-height:${Math.round(size * 1.6)}px;color:${opts.muted ? s.muted : s.text}${wrap}">${body.html}</p>`,
		opts.top ?? 0,
		opts.bottom ?? 14,
		opts.align ?? "left"
	);
	return { html, text: body.text };
}

/** A small uppercase label. */
export function label(
	textValue: string,
	tone: Tone,
	opts: { top?: number; bottom?: number } = {}
): Part {
	const s = TONES[tone];
	return {
		html: row(
			tone,
			`<div style="font-family:${FONT_BODY};font-size:11px;line-height:16px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${s.label}">${esc(textValue)}</div>`,
			opts.top ?? 6,
			opts.bottom ?? 8
		),
		text: textValue.toUpperCase(),
	};
}

/** A tan menu plate with an ink title: the section header of the TF2 menus. */
export function plate(
	title: string,
	tone: Tone,
	opts: { note?: string; top?: number } = {}
): Part {
	const note = opts.note
		? `<td align="right" style="padding:7px 12px 6px 6px;font-family:${FONT_BODY};font-size:11px;line-height:14px;font-weight:bold;color:${C.ink};text-transform:uppercase;letter-spacing:1px;white-space:nowrap">${esc(opts.note)}</td>`
		: "";
	const inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.plate}" style="background-color:${C.plate};background-image:linear-gradient(180deg,${C.plateHi} 0%,${C.plate} 60%,${C.plateLo} 100%);border:1px solid ${C.plateEdge};border-radius:2px"><tr><td class="h" style="padding:7px 12px 5px 12px;font-family:${FONT_HEAD};font-size:19px;line-height:22px;font-weight:bold;letter-spacing:0.5px;text-transform:uppercase;color:${C.ink}">${esc(title)}</td>${note}</tr></table>`;
	return {
		html: row(tone, inner, opts.top ?? 10, 14),
		text: `${title.toUpperCase()}${opts.note ? ` (${opts.note})` : ""}\n${"-".repeat(Math.min(40, title.length + (opts.note ? opts.note.length + 3 : 0)))}`,
	};
}

/** A bulletproof button. Tan plate by default, RED for the main call. */
export function button(
	labelText: string,
	href: string,
	tone: Tone,
	opts: {
		variant?: "tan" | "red";
		align?: "left" | "center";
		top?: number;
		bottom?: number;
	} = {}
): Part {
	const red = opts.variant === "red";
	const bg = red ? C.red : C.plate;
	const grad = red
		? `linear-gradient(180deg,#cf4d50 0%,${C.red} 55%,${C.redDark} 100%)`
		: `linear-gradient(180deg,${C.plateHi} 0%,${C.plate} 55%,${C.plateLo} 100%)`;
	const edge = red ? "#5e1a1c" : C.plateEdge;
	const fg = red ? C.paper : C.ink;
	const align = opts.align ?? "left";
	const inner = `<table role="presentation" class="btn" cellpadding="0" cellspacing="0" border="0" align="${align}" style="margin:0 ${align === "center" ? "auto" : "0"}"><tr><td align="center" bgcolor="${bg}" style="background-color:${bg};background-image:${grad};border:1px solid ${edge};border-radius:3px;mso-padding-alt:13px 30px"><a href="${esc(href)}" target="_blank" class="h" style="display:inline-block;padding:13px 30px;font-family:${FONT_HEAD};font-size:19px;line-height:22px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:${fg};text-decoration:none;border-radius:3px">${esc(labelText)}</a></td></tr></table>`;
	return {
		html: row(tone, inner, opts.top ?? 6, opts.bottom ?? 20, align),
		text: `${labelText}: ${href}`,
	};
}

/** A confirmation code, big and spaced, on a tan plate. */
export function codePlate(code: string, tone: Tone): Part {
	const inner = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="left"><tr><td bgcolor="${C.paper}" style="background-color:${C.paper};border:1px solid ${C.plateEdge};border-left:5px solid ${C.red};padding:12px 22px 10px 18px;font-family:${FONT_HEAD};font-size:34px;line-height:38px;font-weight:bold;letter-spacing:8px;color:${C.ink}" class="h">${esc(code)}</td></tr></table>`;
	return { html: row(tone, inner, 2, 18), text: `Code: ${code}` };
}

/** Label and value rows in one tile: device, place, time. */
export function facts(
	rows: { label: string; value: string }[],
	tone: Tone,
	opts: { bottom?: number } = {}
): Part {
	const s = TONES[tone];
	const cells = rows
		.map(
			(r, i) =>
				`<tr><td valign="top" width="34%" style="width:34%;padding:${i === 0 ? 12 : 4}px 10px ${i === rows.length - 1 ? 12 : 4}px 14px;font-family:${FONT_BODY};font-size:10px;line-height:19px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:${s.label}">${esc(r.label)}</td><td valign="top" style="padding:${i === 0 ? 12 : 4}px 14px ${i === rows.length - 1 ? 12 : 4}px 0;font-family:${FONT_BODY};font-size:14px;line-height:19px;color:${s.strong}">${esc(r.value)}</td></tr>`
		)
		.join("");
	return {
		html: row(
			tone,
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${s.tile}" style="background-color:${s.tile};border:1px solid ${s.tileEdge}">${cells}</table>`,
			0,
			opts.bottom ?? 18
		),
		text: rows.map((r) => `${r.label}: ${r.value}`).join("\n"),
	};
}

export interface Stat {
	label: string;
	value: string;
	note?: string;
	/** A colour for the value, e.g. gold for XP on dark. */
	color?: string;
}

/** Numbers in tiles, three to a row. */
export function stats(
	list: Stat[],
	tone: Tone,
	opts: { bottom?: number } = {}
): Part {
	const s = TONES[tone];
	const rows: string[] = [];
	for (let i = 0; i < list.length; i += 3) {
		const chunk = list.slice(i, i + 3);
		const cells = chunk
			.map((stat, j) => {
				const gap = j < chunk.length - 1 ? "padding-right:8px;" : "";
				return `<td width="33%" valign="top" style="width:33%;${gap}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${s.tile}" style="background-color:${s.tile};border:1px solid ${s.tileEdge}"><tr><td style="padding:11px 10px 10px 12px"><div style="font-family:${FONT_BODY};font-size:10px;line-height:13px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:${s.label}">${esc(stat.label)}</div><div class="h stat" style="margin-top:4px;font-family:${FONT_HEAD};font-size:30px;line-height:32px;font-weight:bold;color:${stat.color ?? s.strong}">${esc(stat.value)}</div>${stat.note ? `<div style="margin-top:2px;font-family:${FONT_BODY};font-size:11px;line-height:15px;color:${s.muted}">${esc(stat.note)}</div>` : ""}</td></tr></table></td>`;
			})
			.join("");
		const filler =
			chunk.length < 3 ? `<td width="${(3 - chunk.length) * 33}%"></td>` : "";
		rows.push(
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:8px"><tr>${cells}${filler}</tr></table>`
		);
	}
	return {
		html: row(tone, rows.join(""), 0, opts.bottom ?? 10),
		text: list
			.map((st) => `${st.label}: ${st.value}${st.note ? ` (${st.note})` : ""}`)
			.join("\n"),
	};
}

/** Bullet lines with small RED squares. */
export function bullets(
	items: (Inline | Inline[])[],
	tone: Tone,
	opts: { bottom?: number } = {}
): Part {
	const s = TONES[tone];
	const lines = items.map((item) => inline(item, tone));
	const html = lines
		.map(
			(line) =>
				`<tr><td width="18" valign="top" style="width:18px;padding:7px 0 0 0"><div style="width:7px;height:7px;line-height:7px;font-size:1px;background-color:${C.red}">&nbsp;</div></td><td valign="top" style="padding:0 0 8px 0;font-family:${FONT_BODY};font-size:14px;line-height:21px;color:${s.text}">${line.html}</td></tr>`
		)
		.join("");
	return {
		html: row(
			tone,
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${html}</table>`,
			0,
			opts.bottom ?? 10
		),
		text: lines.map((l) => `- ${l.text}`).join("\n"),
	};
}

/** A progress bar: current of target, filled RED on paper or gold on dark. */
export function bar(
	fraction: number,
	tone: Tone,
	opts: { fill?: string; height?: number } = {}
): string {
	const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
	const fill = opts.fill ?? (tone === "paper" ? C.red : C.gold);
	const track = tone === "paper" ? "#d9cba7" : C.timber;
	const h = opts.height ?? 8;
	const filled =
		pct > 0
			? `<td width="${pct}%" bgcolor="${fill}" style="width:${pct}%;background-color:${fill};height:${h}px;line-height:${h}px;font-size:1px">&nbsp;</td>`
			: "";
	const rest =
		pct < 100
			? `<td width="${100 - pct}%" bgcolor="${track}" style="width:${100 - pct}%;background-color:${track};height:${h}px;line-height:${h}px;font-size:1px">&nbsp;</td>`
			: "";
	return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${tone === "paper" ? C.paperEdge : C.panelEdge}"><tr>${filled}${rest}</tr></table>`;
}

/** An image on the left, words on the right; stacks on phones. */
export function media(
	img: { src: string; alt: string; width: number; height: number; bg?: string },
	content: string,
	contentText: string,
	tone: Tone,
	opts: { bottom?: number } = {}
): Part {
	const imgTag = `<img src="${esc(img.src)}" width="${img.width}" height="${img.height}" alt="${esc(img.alt)}" style="display:block;width:${img.width}px;max-width:100%;height:auto;border:0${img.bg ? `;background-color:${img.bg}` : ""}">`;
	const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="stack" width="${img.width}" valign="top" style="width:${img.width}px;padding:0 16px 8px 0">${imgTag}</td><td class="stack" valign="top" style="padding:0">${content}</td></tr></table>`;
	return { html: row(tone, html, 0, opts.bottom ?? 14), text: contentText };
}

/** A thin rule. */
export function rule(
	tone: Tone,
	opts: { top?: number; bottom?: number } = {}
): Part {
	const colour = tone === "paper" ? C.paperEdge : C.panelEdge;
	return {
		html: row(
			tone,
			`<div style="height:1px;line-height:1px;font-size:1px;background-color:${colour}">&nbsp;</div>`,
			opts.top ?? 6,
			opts.bottom ?? 18
		),
		text: "",
	};
}

export function spacer(height: number, tone: Tone): Part {
	return {
		html: row(
			tone,
			`<div style="height:${height}px;line-height:${height}px;font-size:1px">&nbsp;</div>`,
			0,
			0
		),
		text: "",
	};
}

/** Raw HTML inside a padded row (the caller escapes). */
export function raw(
	html: string,
	text: string,
	tone: Tone,
	opts: { top?: number; bottom?: number } = {}
): Part {
	return { html: row(tone, html, opts.top ?? 0, opts.bottom ?? 14), text };
}

// ---------- Containers ----------

/**
 * The Mann Co. dossier: a paper sheet on the dark desk, with a form line at
 * the top and an optional RED stamp.
 */
export function sheet(
	content: Part,
	opts: { form: string; fileNo?: string; stamp?: string }
): Part {
	const stamp = opts.stamp
		? `<td align="right" valign="middle" style="padding:0 0 0 8px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="h" style="border:2px solid ${C.red};padding:4px 8px 2px 8px;font-family:${FONT_HEAD};font-size:15px;line-height:17px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.red};white-space:nowrap">${esc(opts.stamp)}</td></tr></table></td>`
		: "";
	const head = `<tr><td class="pp" style="padding:16px 26px 0 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="font-family:${FONT_BODY};font-size:10px;line-height:15px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${C.inkMuted}">${esc(opts.form)}${opts.fileNo ? `<br><span style="color:${C.red}">${esc(opts.fileNo)}</span>` : ""}</td>${stamp}</tr></table><div style="height:2px;line-height:2px;font-size:1px;background-color:${C.ink};margin-top:10px">&nbsp;</div><div style="height:1px;line-height:1px;font-size:1px;background-color:${C.ink};margin-top:2px;margin-bottom:18px">&nbsp;</div></td></tr>`;
	const html = `<tr><td class="sheet" bgcolor="${C.panel}" style="background-color:${C.panel};padding:0 16px 16px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.paper}" style="background-color:${C.paper};border:1px solid ${C.paperEdge};border-bottom:3px solid ${C.paperEdge}">${head}${content.html}<tr><td style="height:10px;line-height:10px;font-size:1px">&nbsp;</td></tr></table></td></tr>`;
	const text = [
		`[ ${opts.form.toUpperCase()}${opts.fileNo ? ` | ${opts.fileNo}` : ""}${opts.stamp ? ` | ${opts.stamp.toUpperCase()}` : ""} ]`,
		content.text,
	]
		.filter(Boolean)
		.join("\n\n");
	return { html, text };
}

/** A dark inset on the paper, for gold XP and quality-coloured item names. */
export function inset(content: Part, opts: { bottom?: number } = {}): Part {
	const html = `<tr><td class="pp" style="padding:0 26px ${opts.bottom ?? 16}px 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.panel}" style="background-color:${C.panel};border:1px solid ${C.ink}"><tr><td style="height:16px;line-height:16px;font-size:1px">&nbsp;</td></tr>${content.html}<tr><td style="height:4px;line-height:4px;font-size:1px">&nbsp;</td></tr></table></td></tr>`;
	return { html, text: content.text };
}
