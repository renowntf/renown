import { mapTheme } from "@/components/map-themes";
import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";
import { mapLabel, missionsOnMap } from "@/lib/share-data";
import { mapPhoto } from "@/lib/site";

export const alt = "A map's profile on Renown";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({
	params,
}: {
	params: Promise<{ mapId: string }>;
}) {
	const { mapId } = await params;
	const theme = mapTheme(mapId);
	const missions = missionsOnMap(mapId);
	return ogCard({
		accent: theme.accent,
		art: mapPhoto(mapId),
		kicker: theme.kicker ?? "Map profile",
		lines: theme.scene ? [theme.scene] : [],
		stats: [
			{
				label: missions === 1 ? "Mission" : "Missions",
				value: String(missions),
			},
		],
		title: mapLabel(mapId),
	});
}
