import { COLLECTOR_MAX_LEVEL, SPELLS } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

export const alt = "A Renown backpack and Collector's Book";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		kicker: "Items",
		lines: [
			"The backpack and the Collector's Book: badges, spells and tokens from play.",
		],
		stats: [
			{ label: "Spells", value: String(SPELLS.length) },
			{ label: "Collector levels", value: String(COLLECTOR_MAX_LEVEL) },
		],
		title: "Backpack",
	});
}
