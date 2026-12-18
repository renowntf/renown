// The colours the fires draw with: TF2's two teams and Australium gold, each
// with the warm ink the site outlines everything in. Matches the --rn-* tokens.

import { prefersReducedMotion } from "@/lib/reduced-motion";

export interface FxPalette {
	core: string;
	ink: string;
	mid: string;
	outer: string;
}

export const FX_INK = "#2a2725";

export const FX_RED: FxPalette = {
	core: "#ffe2a8",
	ink: FX_INK,
	mid: "#f08a3c",
	outer: "#b8383b",
};

export const FX_BLU: FxPalette = {
	core: "#eaf7ff",
	ink: "#1f2a33",
	mid: "#8cc8e8",
	outer: "#5885a2",
};

export const FX_GOLD: FxPalette = {
	core: "#fff4c8",
	ink: "#3a2a12",
	mid: "#f6d264",
	outer: "#c9952c",
};

/** Cursed: a purple curse with TF2's spell-green core. */
export const FX_CURSE: FxPalette = {
	core: "#b9ef62",
	ink: "#1d1426",
	mid: "#a56fd6",
	outer: "#6e3b94",
};

/** "#rrggbb" to three numbers from 0 to 1, for a shader. */
export function hexToRgb(hex: string): [number, number, number] {
	const part = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16) / 255;
	return [part(1), part(3), part(5)];
}

export function fxReducedMotion(): boolean {
	return prefersReducedMotion();
}
