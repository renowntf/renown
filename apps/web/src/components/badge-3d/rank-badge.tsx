// TF2's own Casual badge of a level, as a picture. Size it with width. The
// live 3D one is badge-3d.tsx; small badges and lists use this, so a page
// never runs dozens of scenes.

import "../../styles/rank-badge.css";

import { badgePicture } from "./badge-picture";

export function RankBadge({
	className,
	label,
	level,
}: {
	className?: string;
	/** Words for a screen reader; without them the badge is decoration. */
	label?: string;
	level: number;
}) {
	const look = {
		className: className ? `rn-rank ${className}` : "rn-rank",
		style: badgePicture(level),
	};
	return label ? (
		<span aria-label={label} role="img" {...look} />
	) : (
		<span aria-hidden="true" {...look} />
	);
}
