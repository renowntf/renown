import { formatRunTime } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";
import { sentenceCase } from "@/lib/sentence-case";
import { loadBoardTop, mapLabel, missionByTimerId } from "@/lib/share-data";
import { mapPhoto } from "@/lib/site";

export const alt = "A mission's records on Renown";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({
	params,
}: {
	params: Promise<{ missionId: string }>;
}) {
	const { missionId } = await params;
	const mission = missionByTimerId(missionId);
	const board = await loadBoardTop(missionId);
	const top = board?.rows[0];
	return ogCard({
		art: mapPhoto(mission?.mapId),
		kicker: mission
			? `${mapLabel(mission.mapId)} · ${sentenceCase(mission.difficulty)}`
			: "Mission records",
		// With no time read, the card names the mission only: no empty board.
		lines: top
			? [
					`World record: ${top.squad.map((member) => member.displayName).join(", ")}`,
				]
			: [],
		stats: [
			...(top
				? [{ label: "World record", value: formatRunTime(top.timeMs) }]
				: []),
			...(mission ? [{ label: "Waves", value: String(mission.waves) }] : []),
			...(board
				? [{ label: "Mercs timed", value: String(board.finishers) }]
				: []),
		],
		title: mission?.name ?? missionId,
	});
}
