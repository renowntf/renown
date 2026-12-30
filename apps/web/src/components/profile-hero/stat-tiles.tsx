"use client";

// The stat tiles of a profile hero (#283): a number and its name, up to six,
// in the order the merc chose. With no stat to show there is no strip.

import type { ProfileStatSource } from "@renown/game-data";
import { profileStatTiles } from "@renown/game-data";
import type { CSSProperties } from "react";

import "../../styles/profile-hero.css";

/** Tiles in one row on a phone: 2 and 4 stand in pairs, the rest in threes. */
function phoneColumns(count: number): number {
	return count === 4 ? 2 : Math.min(count, 3);
}

export function StatTiles({
	label,
	picks,
	source,
}: {
	label: string;
	picks: readonly string[];
	source: ProfileStatSource;
}) {
	const tiles = profileStatTiles(picks, source);
	if (tiles.length === 0) {
		return null;
	}
	return (
		<ul
			aria-label={label}
			className="ph-tiles"
			data-testid="profile-stats"
			style={
				{
					"--ph-phone": phoneColumns(tiles.length),
					"--ph-wide": tiles.length,
				} as CSSProperties
			}
		>
			{tiles.map((tile) => (
				<li key={tile.key} title={tile.full}>
					<b>{tile.value}</b>
					<small>{tile.label}</small>
				</li>
			))}
		</ul>
	);
}
