import { MVM_MISSIONS, SEASON_CONTRACTS } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

export const alt =
	"Renown contracts: daily, weekly and season orders for Mann vs. Machine";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
	return ogCard({
		art: "/assets/maps/mvm_decoy.png",
		kicker: "Contracts",
		lines: [
			"Daily, weekly and season orders. Destroy robots, clear waves, get paid.",
		],
		stats: [
			{ label: "Stock missions", value: String(MVM_MISSIONS.length) },
			{ label: "Season contracts", value: String(SEASON_CONTRACTS.length) },
		],
		title: "Orders from Mann Co.",
	});
}
