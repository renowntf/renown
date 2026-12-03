import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { sentenceCase } from "@/lib/sentence-case";
import { mapLabel, missionByTimerId } from "@/lib/share-data";
import { pageMeta } from "@/lib/site";

// The board itself is read in the browser, from the address and the API.

type Params = { params: Promise<{ missionId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const { missionId } = await params;
	const path = `/records/${encodeURIComponent(missionId)}`;
	const mission = missionByTimerId(missionId);
	if (!mission) {
		return pageMeta({
			siteCard: false,
			description:
				"World and season records for a timed Mann vs. Machine mission on Renown.",
			path,
			noIndex: true,
			title: "Mission records",
		});
	}
	const map = mapLabel(mission.mapId);
	return pageMeta({
		siteCard: false,
		description: `Fastest clears of ${mission.name}, the ${mission.difficulty} ${mission.waves}-wave Mann vs. Machine mission on ${map}. World record, season record and every timed run on Renown.`,
		path,
		title: `${mission.name} (${sentenceCase(mission.difficulty)}) records`,
	});
}

export default async function RecordsBoardPage({ params }: Params) {
	const { missionId } = await params;
	const mission = missionByTimerId(missionId);
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Records", path: "/records" },
					...(mission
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
