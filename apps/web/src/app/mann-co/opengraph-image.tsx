import { SPELL_SHOP_ITEMS } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

export const alt = "The Renown Store";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

const CHEAPEST_SPELL = Math.min(
	...SPELL_SHOP_ITEMS.map((item) => item.costBars)
);

export default function Image() {
	return ogCard({
		art: "/assets/maps/mvm_mannworks.png",
		kicker: "Mann Co.",
		lines: [
			"Cosmetics, taunts and spells, never power.",
			"Everything is paid with Australium bars you earn in play.",
		],
		stats: [
			{ label: "Weapon spells", value: String(SPELL_SHOP_ITEMS.length) },
			...(Number.isFinite(CHEAPEST_SPELL)
				? [{ label: "Bars, cheapest spell", value: String(CHEAPEST_SPELL) }]
				: []),
		],
		title: "The Renown Store",
	});
}
