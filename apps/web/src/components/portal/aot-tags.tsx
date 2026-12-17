// Attack on Teufort's two tags (issue #177): "AOT", then the side the mercs
// play for the whole mission, Attack or Defend. They stand by the mission's
// name wherever a mission shows: the mission picker, the order sheet, the
// queue, the live map, the server list and the run reports. A Mann vs.
// Machine mission (a null side) has none. Look: styles/aot-tags.css.

import type { AotSide } from "@renown/game-data";
import { AOT_SIDE_LABELS } from "@renown/game-data";

import { aotSideLabel } from "../aot-words";

import "../../styles/aot-tags.css";

export function AotTags({
	className,
	side,
	size = "md",
}: {
	className?: string;
	/** The mission's side; null or missing for a Mann vs. Machine mission. */
	side: AotSide | null | undefined;
	/** "sm" for a tight line: a list row, a bar. */
	size?: "md" | "sm";
}) {
	if (!side) {
		return null;
	}
	const label = aotSideLabel(side);
	const classes = ["rn-aot", size === "sm" ? "rn-aot--sm" : "", className]
		.filter(Boolean)
		.join(" ");
	return (
		<span
			className={classes}
			data-side={side}
			data-testid="aot-tags"
			title={label}
		>
			<span aria-hidden="true" className="rn-tag rn-aot__mode">
				AOT
			</span>
			<span aria-hidden="true" className="rn-tag rn-aot__side">
				{AOT_SIDE_LABELS[side]}
			</span>
			<span className="sr-only">{label}</span>
		</span>
	);
}
