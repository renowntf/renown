import { formatRunTime, TIMER_TRACK_LABELS } from "@renown/game-data";

import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";
import { countStat } from "@/lib/og-words";
import { sentenceCase } from "@/lib/sentence-case";
import { loadTopBoard, mapLabel, missionByTimerId } from "@/lib/share-data";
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
	const board = await loadTopBoard(missionId);
	const top = board?.record;
	// A time on another board is not the mission's own record: name the board.
	const record =
		board && board.track !== "mission"
			? `${TIMER_TRACK_LABELS[board.track]} record`
			: "World record";
	return ogCard({
		art: mapPhoto(mission?.mapId),
		kicker: mission
			? `${mapLabel(mission.mapId)} · ${sentenceCase(mission.difficulty)}`
			: "Mission records",
		// With no time, the card names the mission only: no empty board.
		lines: top
			? [
					`${record}: ${top.squad.map((member) => member.displayName).join(", ")}`,
				]
			: [],
		stats: [
			...(top ? [{ label: record, value: formatRunTime(top.timeMs) }] : []),
			...(mission ? [countStat(mission.waves, "Wave", "Waves")] : []),
			...(board
				? [countStat(board.finishers, "Merc timed", "Mercs timed")]
				: []),
		],
		title: mission?.name ?? missionId,
	});
}
