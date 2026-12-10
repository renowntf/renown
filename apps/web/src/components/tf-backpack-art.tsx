// TF2's own backpack art for metal and paint (public/assets/tf2/metal and
// paint, from the game's tf2_textures archive), and the Australium bar:
//
// - The Australium bar is Renown's one currency: the game's gold bar
//   (public/assets/tf2/australium-bar.webp, from the TF2 Wiki's Australium Bar
//   Model). An amount is the bar and a whole number, never a fraction.
// - Scrap, Reclaimed and Refined Metal are the game's "pile of junk" icons
//   (backpack/crafting/pile_of_junk, 2 and 3).
// - A paint can is the game's can with its paint layer tinted in the paint's
//   colour, the way TF2's backpack tints paintcan_paintcolor over paintcan.
//   Team Spirit is the game's pair of RED and BLU cans, each drip tinted.
//
// Styles: styles/tf-backpack-art.css.

import type { CSSProperties } from "react";

export type MetalKind = "scrap" | "reclaimed" | "refined";

/** Each metal's icon. */
export const METAL_ART: Readonly<Record<MetalKind, string>> = {
	reclaimed: "/assets/tf2/metal/reclaimed.webp",
	refined: "/assets/tf2/metal/refined.webp",
	scrap: "/assets/tf2/metal/scrap.webp",
};

/** The Australium bar's icon. */
export const BAR_ART = "/assets/tf2/australium-bar.webp";

const barCount = new Intl.NumberFormat("en-US");

/** Bars are whole: never below zero, never a fraction. */
function wholeBars(amount: number): number {
	return Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
}

/** How a number of bars is read out: "1 Australium bar", "12 Australium bars". */
export function barsLabel(amount: number): string {
	const whole = wholeBars(amount);
	return `${barCount.format(whole)} Australium ${whole === 1 ? "bar" : "bars"}`;
}

/** The Australium bar, as an inline picture. Size it with width. */
export function TfBar({ className }: { className?: string }) {
	return (
		<i
			aria-hidden="true"
			className={`tf-bar${className ? ` ${className}` : ""}`}
		/>
	);
}

/**
 * An amount of Australium bars: the bar, then the whole number ("12").
 * `size` "lg" is for a balance or a price that leads its panel.
 */
export function BarAmount({
	amount,
	className,
	size = "sm",
}: {
	amount: number;
	className?: string;
	size?: "sm" | "lg";
}) {
	return (
		<span
			aria-label={barsLabel(amount)}
			className={`tf-bars${className ? ` ${className}` : ""}`}
			data-size={size}
			role="img"
		>
			<TfBar />
			<b>{barCount.format(wholeBars(amount))}</b>
		</span>
	);
}

/** Team Spirit's two colours, as the game's item schema sets them. */
export const TEAM_SPIRIT_RED = "#b8383b";
export const TEAM_SPIRIT_BLU = "#5885a2";

/** A can with no colour set: TF2's own brown sample paint. */
const PLAIN = "#7c6c57";

/** A metal's icon, as an inline picture. */
export function TfMetal({
	className,
	kind,
}: {
	className?: string;
	kind: MetalKind;
}) {
	return (
		<i
			aria-hidden="true"
			className={`tf-metal${className ? ` ${className}` : ""}`}
			data-metal={kind}
		/>
	);
}

/**
 * TF2's paint can in a paint's colour. `color` is a CSS colour, or "team"
 * for Team Spirit's RED and BLU pair. `shine` adds a slow gold glint, for the
 * Australium paint.
 */
export function TfPaintCan({
	className,
	color,
	shine = false,
}: {
	className?: string;
	color?: string;
	shine?: boolean;
}) {
	const team = color === "team";
	return (
		<span
			aria-hidden="true"
			className={`tf-can${className ? ` ${className}` : ""}`}
			data-shine={shine}
			data-team={team}
			style={
				{
					"--paint": team ? TEAM_SPIRIT_RED : (color ?? PLAIN),
					"--paint-2": TEAM_SPIRIT_BLU,
				} as CSSProperties
			}
		>
			<i className="tf-can__coat" />
			{team ? <i className="tf-can__coat tf-can__coat--blu" /> : null}
		</span>
	);
}
