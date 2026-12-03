import { OG_CONTENT_TYPE, OG_SIZE, ogCard, ogOrdinal } from "@/lib/og";
import { loadPlayer } from "@/lib/share-data";

export const alt = "A merc's records on Renown";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({
	params,
}: {
	params: Promise<{ steamId: string }>;
}) {
	const { steamId } = await params;
	const player = await loadPlayer(steamId);
	if (!player) {
		return ogCard({
			kicker: "Merc records",
			lines: ["Personal bests and standing in timed Mann vs. Machine."],
			title: "Renown records",
		});
	}
	const records = player.personalBests.filter(
		(best) => best.place === 1
	).length;
	const topTen = player.personalBests.filter(
		(best) => best.place > 0 && best.place <= 10
	).length;
	return ogCard({
		kicker: "Merc records",
		lines: ["Personal bests in timed Mann vs. Machine."],
		stamp:
			records > 0
				? `${records} world record${records === 1 ? "" : "s"}`
				: undefined,
		stats: [
			...(player.ranking
				? [{ label: "All time", value: ogOrdinal(player.ranking.place) }]
				: []),
			...(player.seasonRanking
				? [
						{
							label: "This season",
							value: ogOrdinal(player.seasonRanking.place),
						},
					]
				: []),
			{ label: "Personal bests", value: String(player.personalBests.length) },
			{ label: "Top tens", value: String(topTen) },
		],
		title: player.displayName,
	});
}
