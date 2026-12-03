import { SPELLS, TF_CLASS_IDS } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

export const alt = "A Renown loadout: classes, weapons and spells";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		kicker: "Loadout",
		lines: ["Every class with its weapon slots, spell slots and cosmetics."],
		stats: [
			{ label: "Classes", value: String(TF_CLASS_IDS.length) },
			{ label: "Spells", value: String(SPELLS.length) },
		],
		title: "Gear up",
	});
}
