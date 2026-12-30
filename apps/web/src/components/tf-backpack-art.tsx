// TF2's own backpack art for the Australium bar and paint (public/assets/tf2):
//
// - The Australium bar is Renown's one currency: TF2's gold ingot in
//   polished 3D gold with the Renown Rosette stamped on top
//   (components/currency-3d). Where a bar leads its panel it is the live,
//   slowly turning bar; small bars in lists and prices are the still picture
//   of the same bar (public/assets/renown/currency/australium-bar.webp). An
//   amount is the bar and a whole number, never a fraction.
// - A paint can (public/assets/tf2/paint, from the game's tf2_textures
//   archive) is the game's can with its paint layer tinted in the paint's
//   colour, the way TF2's backpack tints paintcan_paintcolor over paintcan.
//   Team Spirit is the game's pair of RED and BLU cans, each drip tinted.
//
// Styles: styles/tf-backpack-art.css.

import type { CSSProperties } from "react";

import { Currency3D } from "./currency-3d/currency-3d";

/** The Australium bar's still picture: a frame of the 3D bar. */
export const BAR_ART = "/assets/renown/currency/australium-bar.webp";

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

/** The short form, where space is tight: "1 bar", "12 bars". */
export function barsShort(amount: number): string {
	const whole = wholeBars(amount);
	return `${barCount.format(whole)} ${whole === 1 ? "bar" : "bars"}`;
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
 * `size` "lg" is for a balance or a price that leads its panel. `live` turns
 * the bar in 3D; it is on for "lg", off for the small ones in lists.
 */
export function BarAmount({
	amount,
	className,
	live,
	size = "sm",
}: {
	amount: number;
	className?: string;
	live?: boolean;
	size?: "sm" | "lg";
}) {
	return (
		<span
			aria-label={barsLabel(amount)}
			className={`tf-bars${className ? ` ${className}` : ""}`}
			data-size={size}
			role="img"
		>
			{(live ?? size === "lg") ? <Currency3D /> : <TfBar />}
			<b>{barCount.format(wholeBars(amount))}</b>
		</span>
	);
}

/** Team Spirit's two colours, as the game's item schema sets them. */
export const TEAM_SPIRIT_RED = "#b8383b";
export const TEAM_SPIRIT_BLU = "#5885a2";

/** A can with no colour set: TF2's own brown sample paint. */
const PLAIN = "#7c6c57";

/**
 * TF2's paint can in a paint's colour. `color` is a CSS colour, or "team"
 * for Team Spirit's RED and BLU pair. `color2` is the second colour of a
 * two-colour paint: its coat is half and half. `shine` adds a slow gold
 * glint, for the Australium paint.
 */
export function TfPaintCan({
	className,
	color,
	color2,
	shine = false,
}: {
	className?: string;
	color?: string;
	color2?: string;
	shine?: boolean;
}) {
	const team = color === "team";
	const second = team ? undefined : color2;
	return (
		<span
			aria-hidden="true"
			className={`tf-can${className ? ` ${className}` : ""}`}
			data-shine={shine}
			data-team={team}
			data-two={second ? true : undefined}
			style={
				{
					"--paint": team ? TEAM_SPIRIT_RED : (color ?? PLAIN),
					"--paint-2": second ?? TEAM_SPIRIT_BLU,
				} as CSSProperties
			}
		>
			<i className="tf-can__coat" />
			{team ? <i className="tf-can__coat tf-can__coat--blu" /> : null}
		</span>
	);
}
