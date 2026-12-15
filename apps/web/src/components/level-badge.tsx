// One badge for every level on the site: the Casual badge TF2 itself gives
// that level (badge-3d/), with the number on it. Classes, weapons, friends,
// the Loadout's class tiles and the season pass button all wear it, so a
// level reads the same wherever it shows. Styles: styles/level-badge.css.

import "../styles/level-badge.css";

import { badgePicture } from "./badge-3d/badge-picture";

/** The number's colour: cream, then bronze, silver and gold as a class or
 * weapon climbs; the season pass's number is gold. */
export type LevelTone = "bronze" | "gold" | "none" | "pass" | "silver";

export function LevelBadge({
	className,
	label,
	level,
	size = "md",
	tone = "none",
}: {
	className?: string;
	/** Words for a screen reader; without them the badge is decoration
	 * beside words that already say the level. */
	label?: string;
	level: number;
	size?: "lg" | "md" | "sm" | "xs";
	tone?: LevelTone;
}) {
	const digits = String(level).length;
	const look = {
		className: className ? `rn-lvbadge ${className}` : "rn-lvbadge",
		"data-digits": digits > 2 ? digits : undefined,
		"data-size": size,
		"data-tone": tone,
		style: badgePicture(level),
	};
	return label ? (
		<span aria-label={label} role="img" {...look}>
			{level}
		</span>
	) : (
		<span aria-hidden="true" {...look}>
			{level}
		</span>
	);
}
