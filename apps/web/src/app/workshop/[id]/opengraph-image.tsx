import {
	PLAYER_MISSION_ID,
	PLAYER_MISSION_MAPS,
	playerMissionTotals,
} from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";
import { countStat } from "@/lib/og-words";
import { loadSharedMission, NO_SUCH_MISSION } from "@/lib/shared-mission";
import { mapPhoto } from "@/lib/site";

export const alt = "A mission from Renown's Mission workshop";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const shared = PLAYER_MISSION_ID.test(id)
		? await loadSharedMission(id)
		: NO_SUCH_MISSION;
	if (shared === null || shared === NO_SUCH_MISSION) {
		return ogCard({
			kicker: "Mission workshop",
			lines: ["Mann vs. Machine missions made by players."],
			title: "Make your own mission",
		});
	}
	const { maker, mission } = shared;
	const map = PLAYER_MISSION_MAPS.find((entry) => entry.id === mission.map);
	const totals = playerMissionTotals(mission);
	return ogCard({
		art: mapPhoto(mission.map),
		kicker: `Mission workshop${map ? ` · ${map.label}` : ""}`,
		lines: [`Made by ${maker.name}`],
		stats: [
			countStat(mission.waves.length, "Wave", "Waves"),
			{ label: "Robots", value: totals.robots.toLocaleString("en-US") },
			{ label: "Credits", value: totals.currency.toLocaleString("en-US") },
		],
		title: mission.title,
	});
}
