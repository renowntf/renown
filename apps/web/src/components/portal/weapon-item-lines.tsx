"use client";

// What TF2's tooltip says about a weapon, in the Loadout's weapon mastery: in
// an open row and in the tip over a closed one (weapon-mastery.tsx).

import { type Tf2Weapon, weaponText } from "@renown/game-data";

/** TF2's attribute lines and description: blue up, red down, white neutral. */
export function ItemLines({ weapon }: { weapon: Tf2Weapon }) {
	const text = weaponText(weapon.id);
	if (!text) {
		return null;
	}
	return (
		<div className="wm-lines">
			{text.lines.map((line, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: fixed item lines
				<p data-tone={line.tone} key={index}>
					{line.text}
				</p>
			))}
			{text.description ? (
				<p className="wm-lines__desc" data-tone="neutral">
					{text.description}
				</p>
			) : null}
		</div>
	);
}
