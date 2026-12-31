// Small choices the share cards (og.tsx) share: the tag's text colour and a
// count's label.

import type { OgStat } from "./og";

const HEX = /#[0-9a-f]{6}/gi;

/** The relative luminance of a #rrggbb colour (WCAG 2). */
function luminance(hex: string): number {
	const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
		const part = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
		return part <= 0.040_45 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	});
	return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

/** How far a text stands out on a background, 1 to 21. On a gradient, its
 *  faintest spot counts. */
export function contrast(text: string, background: string): number {
	const own = luminance(text);
	const spots = (background.match(HEX) ?? []).map((hex) => {
		const other = luminance(hex);
		return (Math.max(own, other) + 0.05) / (Math.min(own, other) + 0.05);
	});
	return spots.length > 0 ? Math.min(...spots) : 1;
}

/** The first text colour, or the second where that one reads better: cream
 *  can't be read on Mannhattan's yellow or Decoy's teal. */
export function readableOn(
	background: string,
	first: string,
	second: string
): string {
	return contrast(second, background) > contrast(first, background)
		? second
		: first;
}

/** A chip for a count: "1 Wave", "7 Waves". */
export function countStat(count: number, one: string, many: string): OgStat {
	return { label: count === 1 ? one : many, value: String(count) };
}
