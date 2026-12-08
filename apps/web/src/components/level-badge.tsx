// One badge for every level on the site: a merc's shield in TF2's paint, a
// metal rim round a dark face with the number struck in cream. Classes,
// weapons, the Loadout's class tiles and the season pass button all wear it,
// so a level reads the same wherever it shows. Styles: styles/level-badge.css.

import "../styles/level-badge.css";

/** The rim's metal: plain gunmetal, then bronze, silver and gold as a class
 * or weapon climbs; "pass" is the season pass's RED face with a gold rim. */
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
