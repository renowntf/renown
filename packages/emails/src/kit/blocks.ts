// Email kit: the blocks a template is built from. Each one renders a table
// row on the letter and its plain-text twin.
//
// Classes on the elements (t-ink, bg-box, ...) are for the dark-mode block in
// the layout. Inline styles always carry the light colours.

import { C, FONT_BODY, FONT_HEAD, FONT_LABEL, tint } from "./palette";
import { type Inline, inline, type Part, row, TONES, type Tone } from "./parts";
import { esc } from "./text";

const BOX = `class="bg-box" bgcolor="${C.box}" style="background-color:${C.box};border:1px solid ${C.line};border-radius:8px`;

/** The small red label above a heading, in the site's label face. */
function eyebrow(textValue: string): string {
	return `<div class="t-red" style="font-family:${FONT_LABEL};font-size:12px;line-height:16px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.link}">${esc(textValue)}</div>`;
}

// ---------- Blocks ----------

/** The opening: a small label, the heading, and the line under it. */
export function hero(opts: {
	kicker: string;
	title: string;
	sub?: Inline | Inline[];
}): Part {
	const sub = opts.sub ? inline(opts.sub, "dark") : null;
	const html = row(
		"dark",
		eyebrow(opts.kicker) +
			`<h1 class="h1 t-head" style="margin:10px 0 0 0;font-family:${FONT_HEAD};font-size:26px;line-height:33px;font-weight:bold;color:${C.head}">${esc(opts.title)}</h1>` +
			(sub
				? `<p class="t-soft" style="margin:14px 0 0 0;font-family:${FONT_BODY};font-size:15px;line-height:24px;color:${C.soft}">${sub.html}</p>`
				: ""),
		8,
		22
	);
	return {
		html,
		text: [`${opts.kicker}\n${opts.title}`, sub?.text]
			.filter(Boolean)
			.join("\n\n"),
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
	const size = opts.size ?? 15;
	const html = row(
		tone,
		`<p class="${opts.muted ? "t-muted" : "t-ink"}" style="margin:0;font-family:${FONT_BODY};font-size:${size}px;line-height:${Math.round(size * 1.6)}px;color:${opts.muted ? s.muted : s.text}${wrap}">${body.html}</p>`,
		opts.top ?? 0,
		opts.bottom ?? 16,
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
	return {
		html: row(tone, eyebrow(textValue), opts.top ?? 6, opts.bottom ?? 10),
		text: textValue.toUpperCase(),
	};
}

/** A section heading with a hairline under it, and an optional note. */
export function plate(
	title: string,
	tone: Tone,
	opts: { note?: string; top?: number } = {}
): Part {
	const under = `border-bottom:1px solid ${C.line}`;
	const note = opts.note
		? `<td align="right" valign="bottom" class="t-muted bd" style="padding:0 0 9px 8px;font-family:${FONT_BODY};font-size:12px;line-height:16px;color:${C.muted};white-space:nowrap;${under}">${esc(opts.note)}</td>`
		: "";
	const inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="bottom" class="t-head bd" style="padding:0 0 8px 0;font-family:${FONT_HEAD};font-size:19px;line-height:24px;font-weight:bold;color:${C.head};${under}">${esc(title)}</td>${note}</tr></table>`;
	return {
		html: row(tone, inner, opts.top ?? 14, 14),
		text: `${title.toUpperCase()}${opts.note ? ` (${opts.note})` : ""}`,
	};
}

/**
 * A bulletproof button. "red" is the one main action of an email: a solid
 * TF2 red plate. "tan" is a quieter second action: a plain link with an arrow.
 */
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
	const align = opts.align ?? "left";
	if (opts.variant !== "red") {
		const inner = `<a href="${esc(href)}" target="_blank" class="lnk" style="font-family:${FONT_BODY};font-size:15px;line-height:22px;font-weight:bold;color:${C.link};text-decoration:none">${esc(labelText)}&nbsp;&rarr;</a>`;
		return {
			html: row(tone, inner, opts.top ?? 0, opts.bottom ?? 20, align),
			text: `${labelText}: ${href}`,
		};
	}
	const inner = `<table role="presentation" class="btn" cellpadding="0" cellspacing="0" border="0" align="${align}" style="margin:0 ${align === "center" ? "auto" : "0"}"><tr><td align="center" bgcolor="${C.red}" style="background-color:${C.red};border-bottom:3px solid ${C.redDark};border-radius:6px;mso-padding-alt:14px 28px"><a href="${esc(href)}" target="_blank" style="display:inline-block;padding:14px 28px 12px 28px;font-family:${FONT_HEAD};font-size:17px;line-height:22px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#fbf6ea;text-decoration:none;border-radius:6px">${esc(labelText)}</a></td></tr></table>`;
	return {
		html: row(tone, inner, opts.top ?? 6, opts.bottom ?? 24, align),
		text: `${labelText}: ${href}`,
	};
}

/** A one-time code in a calm box: big, spaced, easy to copy. */
export function codePlate(code: string, tone: Tone): Part {
	const inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${BOX}"><tr><td align="center" class="t-head" style="padding:22px 12px 20px 12px;font-family:${FONT_BODY};font-size:26px;line-height:33px;font-weight:bold;letter-spacing:8px;color:${C.head}">${esc(code)}</td></tr></table>`;
	return { html: row(tone, inner, 0, 18), text: `Code: ${code}` };
}

/** Label and value rows in a soft box: device, place, time. */
export function facts(
	rows: { label: string; value: string }[],
	tone: Tone,
	opts: { bottom?: number } = {}
): Part {
	const cells = rows
		.map((r, i) => {
			const line =
				i < rows.length - 1 ? `border-bottom:1px solid ${C.line};` : "";
			return `<tr><td valign="top" width="36%" class="t-muted bd" style="width:36%;${line}padding:11px 10px 11px 18px;font-family:${FONT_BODY};font-size:13px;line-height:20px;color:${C.muted}">${esc(r.label)}</td><td valign="top" class="t-head bd" style="${line}padding:11px 18px 11px 0;font-family:${FONT_BODY};font-size:14px;line-height:20px;color:${C.head}">${esc(r.value)}</td></tr>`;
		})
		.join("");
	return {
		html: row(
			tone,
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${BOX}">${cells}</table>`,
			0,
			opts.bottom ?? 20
		),
		text: rows.map((r) => `${r.label}: ${r.value}`).join("\n"),
	};
}

export interface Stat {
	/** A colour for the value, e.g. gold for XP. Game colours get a twin. */
	color?: string;
	label: string;
	note?: string;
	value: string;
}

/** Numbers side by side in one soft box, three to a row. */
export function stats(
	list: Stat[],
	tone: Tone,
	opts: { bottom?: number } = {}
): Part {
	const rows: string[] = [];
	const perRow = Math.min(3, Math.max(1, list.length));
	const width = Math.floor(100 / perRow);
	for (let i = 0; i < list.length; i += perRow) {
		const chunk = list.slice(i, i + perRow);
		const last = i + perRow >= list.length;
		const cells = chunk
			.map((stat) => {
				const t = stat.color ? tint(stat.color) : { cls: "", color: C.head };
				const cls = `${t.cls || "t-head"} stat`;
				const pad = last ? "14px 12px 16px 18px" : "14px 12px 4px 18px";
				return `<td width="${width}%" valign="top" class="stack" style="width:${width}%;padding:${pad}"><div class="t-muted" style="font-family:${FONT_BODY};font-size:12px;line-height:16px;color:${C.muted}">${esc(stat.label)}</div><div class="${cls}" style="margin-top:4px;font-family:${FONT_HEAD};font-size:24px;line-height:30px;font-weight:bold;color:${t.color}">${esc(stat.value)}</div>${stat.note ? `<div class="t-muted" style="margin-top:2px;font-family:${FONT_BODY};font-size:12px;line-height:16px;color:${C.muted}">${esc(stat.note)}</div>` : ""}</td>`;
			})
			.join("");
		const filler =
			chunk.length < perRow
				? `<td width="${(perRow - chunk.length) * width}%" class="hide-sm"></td>`
				: "";
		rows.push(`<tr>${cells}${filler}</tr>`);
	}
	return {
		html: row(
			tone,
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${BOX}">${rows.join("")}</table>`,
			0,
			opts.bottom ?? 20
		),
		text: list
			.map((st) => `${st.label}: ${st.value}${st.note ? ` (${st.note})` : ""}`)
			.join("\n"),
	};
}

/** Bullet lines with small red squares, like the TF2 menus. */
export function bullets(
	items: (Inline | Inline[])[],
	tone: Tone,
	opts: { bottom?: number } = {}
): Part {
	const lines = items.map((item) => inline(item, tone));
	const html = lines
		.map(
			(line) =>
				`<tr><td width="18" valign="top" style="width:18px;padding:9px 0 0 0"><div style="width:6px;height:6px;line-height:6px;font-size:1px;background-color:${C.red}">&nbsp;</div></td><td valign="top" class="t-ink" style="padding:0 0 8px 0;font-family:${FONT_BODY};font-size:15px;line-height:24px;color:${C.ink}">${line.html}</td></tr>`
		)
		.join("");
	return {
		html: row(
			tone,
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${html}</table>`,
			0,
			opts.bottom ?? 12
		),
		text: lines.map((l) => `- ${l.text}`).join("\n"),
	};
}

/** A progress bar: a red (or given colour) fill on a soft track. */
export function bar(
	fraction: number,
	_tone: Tone,
	opts: { fill?: string; height?: number } = {}
): string {
	const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
	const fill = tint(opts.fill ?? C.red);
	const h = opts.height ?? 8;
	const cell = (width: number, color: string, cls: string) =>
		`<td width="${width}%" bgcolor="${color}"${cls ? ` class="${cls}"` : ""} style="width:${width}%;background-color:${color};height:${h}px;line-height:${h}px;font-size:1px">&nbsp;</td>`;
	const filled =
		pct > 0 ? cell(pct, fill.color, fill.cls ? `bg-${fill.cls}` : "") : "";
	const rest = pct < 100 ? cell(100 - pct, C.track, "trk") : "";
	return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:4px;overflow:hidden"><tr>${filled}${rest}</tr></table>`;
}

/** An image on the left, words on the right; stacks on phones. */
export function media(
	img: { src: string; alt: string; width: number; height: number; bg?: string },
	content: string,
	contentText: string,
	tone: Tone,
	opts: { bottom?: number } = {}
): Part {
	const imgTag = `<img src="${esc(img.src)}" width="${img.width}" height="${img.height}" alt="${esc(img.alt)}" style="display:block;width:${img.width}px;max-width:100%;height:auto;border:0;border-radius:6px${img.bg ? `;background-color:${img.bg}` : ""}">`;
	const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="stack" width="${img.width}" valign="top" style="width:${img.width}px;padding:0 18px 10px 0">${imgTag}</td><td class="stack" valign="top" style="padding:0">${content}</td></tr></table>`;
	return { html: row(tone, html, 0, opts.bottom ?? 16), text: contentText };
}

/** A hairline. */
export function rule(
	tone: Tone,
	opts: { top?: number; bottom?: number } = {}
): Part {
	return {
		html: row(
			tone,
			`<div class="hr" style="height:1px;line-height:1px;font-size:1px;background-color:${C.line}">&nbsp;</div>`,
			opts.top ?? 6,
			opts.bottom ?? 22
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
	return { html: row(tone, html, opts.top ?? 0, opts.bottom ?? 16), text };
}

// ---------- Containers ----------

/**
 * A titled section of the letter: a small label line ("Order 4f2a") with an
 * optional status badge ("Paid"), then the content.
 */
export function sheet(
	content: Part,
	opts: { form: string; fileNo?: string; stamp?: string }
): Part {
	const badge = opts.stamp
		? `<td align="right" valign="middle" style="padding:0 0 0 8px"><span class="t-red" style="display:inline-block;padding:3px 9px 2px 9px;border:1px solid ${C.red};border-radius:20px;font-family:${FONT_LABEL};font-size:11px;line-height:14px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.link};white-space:nowrap">${esc(opts.stamp)}</span></td>`
		: "";
	const meta = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" class="t-muted" style="font-family:${FONT_LABEL};font-size:12px;line-height:16px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.muted}">${esc(opts.form)}${opts.fileNo ? `&nbsp;&middot;&nbsp;${esc(opts.fileNo)}` : ""}</td>${badge}</tr></table>`;
	const html = row("dark", meta, 4, 12) + content.html;
	const text = [
		`${opts.form.toUpperCase()}${opts.fileNo ? ` | ${opts.fileNo}` : ""}${opts.stamp ? ` | ${opts.stamp.toUpperCase()}` : ""}`,
		content.text,
	]
		.filter(Boolean)
		.join("\n\n");
	return { html, text };
}

/** A soft box on the letter, for lists that belong together. */
export function inset(content: Part, opts: { bottom?: number } = {}): Part {
	const html = `<tr><td class="px" style="padding:0 40px ${opts.bottom ?? 20}px 40px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${BOX}"><tr><td style="height:18px;line-height:18px;font-size:1px">&nbsp;</td></tr>${content.html}<tr><td style="height:2px;line-height:2px;font-size:1px">&nbsp;</td></tr></table></td></tr>`;
	return { html, text: content.text };
}
