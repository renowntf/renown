// A Loadout tile's item card, after TF2's own: the name in the item's colour,
// then what TF2 says about it (quality, Strange rank and parts, war paint,
// wear, killstreak, sheen, unusual effect, paint). Only TF2's own stock says
// where it comes from. A pointer shows it under the tile; a phone, with no
// pointer, shows the lines the name does not already say under the name
// instead (styles/loadout/item-card.css).

import type { ItemFact } from "./loadout-item-facts";

function factText(fact: ItemFact): string {
	return fact.label ? `${fact.label}: ${fact.text}` : fact.text;
}

/** The card that opens under a tile on hover or keyboard focus. */
export function ItemCard({
	facts,
	name,
	real,
}: {
	facts: readonly ItemFact[];
	name: string;
	/** True for the player's own item; false for TF2's stock. */
	real: boolean;
}) {
	return (
		<span className="ld-card">
			{/* The tile already says the name to a screen reader. */}
			<b aria-hidden="true" className="ld-card__name">
				{name}
			</b>
			{facts.map((fact) => (
				<span
					className="ld-card__line"
					data-tone={fact.tone}
					key={factText(fact)}
				>
					{factText(fact)}
				</span>
			))}
			{real ? null : <span className="ld-card__foot">TF2 stock</span>}
		</span>
	);
}

/** On a phone, the lines the name does not say, small under it. */
export function ItemFactLines({ facts }: { facts: readonly ItemFact[] }) {
	return facts
		.filter((fact) => !fact.inName)
		.map((fact) => (
			<small
				className="ld-item__fact"
				data-tone={fact.tone}
				key={factText(fact)}
			>
				{factText(fact)}
			</small>
		));
}
