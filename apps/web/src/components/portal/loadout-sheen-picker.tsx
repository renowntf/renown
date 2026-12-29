"use client";

// The sheen of one weapon, in the Loadout's finish sheet
// (loadout-finishes.tsx): follow the sheen slot, which is on every weapon,
// or wear one of the merc's own sheens on this weapon alone. One press
// saves, and the merc on the Loadout holds the weapon with it.

import type { CSSProperties } from "react";

import type { CosmeticItem } from "../cosmetics/types";
import { type SheenBox, sheenName } from "./loadout-sheen-rules";
import { TEAM_BLU, TEAM_RED } from "./locker-view-items";

/** The sheen's colour as a dot: half RED, half BLU for Team Shine. */
function swatch(item: CosmeticItem | undefined): CSSProperties | undefined {
	if (!item?.color) {
		return;
	}
	return {
		background:
			item.color === "team"
				? `linear-gradient(90deg, ${TEAM_RED} 50%, ${TEAM_BLU} 50%)`
				: item.color,
	};
}

function Choice({
	busy,
	item,
	label,
	on,
	onPick,
}: {
	busy: boolean;
	/** The sheen the choice shows; none for no sheen. */
	item: CosmeticItem | undefined;
	label: string;
	on: boolean;
	onPick: () => void;
}) {
	return (
		<button
			aria-pressed={on}
			className="ld-sheen"
			data-sound="item-pick"
			disabled={busy}
			onClick={onPick}
			type="button"
		>
			<span
				aria-hidden="true"
				className="ld-sheen__dot"
				data-none={!item?.color}
				style={swatch(item)}
			/>
			{label}
		</button>
	);
}

export function SheenPicker({
	box: { options, picked, weapon },
	busy,
	onPick,
	slot,
}: {
	box: SheenBox;
	busy: boolean;
	/** A sheen for this weapon, or null to follow the sheen slot. */
	onPick: (item: CosmeticItem | null) => void;
	/** The sheen of the sheen slot, on every weapon without its own. */
	slot: CosmeticItem | undefined;
}) {
	return (
		<section
			aria-label={`Sheen of your ${weapon.name}`}
			className="ld-sheens"
			data-testid="weapon-sheens"
		>
			<h3>{weapon.name} sheen</h3>
			<div className="ld-sheens__row">
				<Choice
					busy={busy}
					item={slot}
					label={`Every weapon: ${slot ? sheenName(slot) : "none"}`}
					on={picked === undefined}
					onPick={() => onPick(null)}
				/>
				{options.map((item) => (
					<Choice
						busy={busy}
						item={item}
						key={item.id}
						label={sheenName(item)}
						on={picked === item.id}
						onPick={() => onPick(item)}
					/>
				))}
			</div>
		</section>
	);
}
