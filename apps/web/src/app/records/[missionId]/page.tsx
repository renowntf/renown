import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { boardPlaceOpen } from "@/lib/records-gate";
import { sentenceCase } from "@/lib/sentence-case";
import { mapLabel, missionByTimerId } from "@/lib/share-data";
import { fitDescription, pageMeta } from "@/lib/site";

// The board itself is read in the browser, from the address and the API.

type Params = { params: Promise<{ missionId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const { missionId } = await params;
	const path = `/records/${encodeURIComponent(missionId)}`;
	const mission = missionByTimerId(missionId);
	if (!mission) {
		return pageMeta({
			description:
				"World and season records for a timed Mann vs. Machine mission on Renown.",
			noIndex: true,
			path,
			siteCard: false,
			title: "Mission records",
		});
	}
	const map = mapLabel(mission.mapId);
	return pageMeta({
		description: fitDescription(
			`Fastest clears of ${mission.name}, the ${mission.difficulty} ${mission.waves}-wave Mann vs. Machine mission on ${map}. World record, season record and every timed run on Renown.`
		),
		path,
		siteCard: false,
		title: `${mission.name} (${sentenceCase(mission.difficulty)}) records`,
	});
}

export default async function RecordsBoardPage({ params }: Params) {
	const { missionId } = await params;
	const mission = missionByTimerId(missionId);
	// The map's page is a crumb only while it is open: a mission can hold a
	// time while its map has no run on record, and that page is a 404.
	const mapOpen = mission
		? await boardPlaceOpen({ entity: mission.mapId, page: "recordsMap" })
		: false;
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Records", path: "/records" },
					...(mission && mapOpen
						? [
								{
									name: mapLabel(mission.mapId),
									path: `/records/map/${encodeURIComponent(mission.mapId)}`,
								},
							]
						: []),
					{
						name: mission?.name ?? "Mission records",
						path: `/records/${encodeURIComponent(missionId)}`,
					},
				]}
			/>
			<RenownPortal initialTab="records" />
		</>
	);
}
