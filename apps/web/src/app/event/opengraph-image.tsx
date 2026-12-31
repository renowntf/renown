import {
	SMISSMAS_CONTRACTS,
	SMISSMAS_REWARDS,
	SMISSMAS_SEASON_NAME,
	SMISSMAS_YEAR,
} from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";
import { mapPhoto } from "@/lib/site";

export const alt =
	"Renown's Smissmas event: holiday contracts and rewards for Mann vs. Machine";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		// The event runs at the Foundry.
		art: mapPhoto("cp_foundry"),
		kicker: "Holiday event",
		lines: [
			"Smissmas contracts, the Santa hat and every reward the event pays.",
		],
		stats: [
			{ label: "Event contracts", value: String(SMISSMAS_CONTRACTS.length) },
			{ label: "Rewards", value: String(SMISSMAS_REWARDS.length) },
		],
		title: `${SMISSMAS_SEASON_NAME} ${SMISSMAS_YEAR}`,
	});
}
