// A route drawn as a row of tiles: the waves of a mission, the points of a
// Raid or the legs of an Escort, with short notes under them. The sentence is
// the label for screen readers.

import type { ReactNode } from "react";

export interface RouteTile {
	/** True for the boss wave: a darker tile. */
	boss?: boolean;
	content: ReactNode;
	key: string;
}

export function RouteTiles({
	ends,
	label,
	tiles,
}: {
	ends: readonly string[];
	label: string;
	tiles: readonly RouteTile[];
}) {
	return (
		<div aria-label={label} className="pl-waves" role="img">
			<span className="pl-waves__row">
				{tiles.map((tile) => (
					<span className={tile.boss ? "is-boss" : undefined} key={tile.key}>
						{tile.content}
					</span>
				))}
			</span>
			<span className="pl-stars__ends">
				{ends.map((end) => (
					<b key={end}>{end}</b>
				))}
			</span>
		</div>
	);
}
