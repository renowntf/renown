import { findMapById } from "@renown/game-data";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import { mapTheme } from "@/components/map-themes";
import RenownPortal from "@/components/renown-portal";
import { mapLabel, missionsOnMap } from "@/lib/share-data";
import { fitDescription, pageMeta } from "@/lib/site";

// A map's profile, read in the browser from the address and the API.

type Params = { params: Promise<{ mapId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const { mapId } = await params;
	const label = mapLabel(mapId);
	const missions = missionsOnMap(mapId);
	const scene = mapTheme(mapId).scene;
	return pageMeta({
		siteCard: false,
		description: fitDescription(
			`${label} in Mann vs. Machine on Renown: ${missions} mission${missions === 1 ? "" : "s"}, the robots that attack it and the fastest clears.`,
			scene ? [scene] : []
		),
		path: `/records/map/${encodeURIComponent(mapId)}`,
		title: `${label} map profile`,
	});
}

export default async function RecordsMapPage({ params }: Params) {
	const { mapId } = await params;
	// An unknown map gets no page, so a made-up address cannot be indexed.
	if (!findMapById(mapId)) {
		notFound();
	}
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Records", path: "/records" },
					{ name: "Maps", path: "/records/map" },
					{
						name: mapLabel(mapId),
						path: `/records/map/${encodeURIComponent(mapId)}`,
					},
				]}
			/>
			<RenownPortal initialTab="records" />
		</>
	);
}
