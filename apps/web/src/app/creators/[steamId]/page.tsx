import {
	CREATORS_HREF,
	type CreatorView,
	creatorHref,
	findWorkshopCreator,
	parseCreatorAnswer,
} from "@renown/game-data";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { CreatorPaper } from "@/components/creators/creator-paper";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { SoloFrame } from "@/components/portal/solo-frame";
import { boardPlaceOpen } from "@/lib/records-gate";
import { readApi } from "@/lib/server-api";
import { pageMeta } from "@/lib/site";

interface Params {
	params: Promise<{ steamId: string }>;
}

const STEAM_64 = /^[0-9]{17}$/;

/** One creator: from the API, or from the catalog when it does not answer.
 * Null for a merc with nothing in Renown. */
const loadCreator = cache(
	async (steamId: string): Promise<CreatorView | null> => {
		if (!STEAM_64.test(steamId)) {
			return null;
		}
		const answer = await readApi(
			`/api/renown/creators/${steamId}`,
			parseCreatorAnswer,
			{ revalidateSeconds: 30 }
		);
		if (answer) {
			return answer.creator;
		}
		const known = findWorkshopCreator(steamId);
		return known
			? {
					avatar: null,
					items: [],
					maps: known.maps.map((map) => map.id),
					missions: known.missions.map((mission) => mission.popfile),
					name: known.name,
					steamId,
				}
			: null;
	}
);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const { steamId } = await params;
	const creator = await loadCreator(steamId);
	return pageMeta({
		description: creator
			? `The maps, missions and Workshop items ${creator.name} made that you find on Renown.`
			: "The people behind the Steam Workshop maps and missions on Renown.",
		noIndex: !creator,
		path: creatorHref(steamId),
		title: creator ? `${creator.name}, creator` : "Workshop creator",
	});
}

export default async function CreatorPage({ params }: Params) {
	const { steamId } = await params;
	const creator = await loadCreator(steamId);
	if (!creator) {
		notFound();
	}
	// Only links that lead somewhere: a map nobody ran has no records page.
	const [openProfile, ...open] = await Promise.all([
		boardPlaceOpen({ entity: steamId, page: "recordsPlayer" }),
		...creator.maps.map((mapId) =>
			boardPlaceOpen({ entity: mapId, page: "recordsMap" })
		),
	]);
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Workshop creators", path: CREATORS_HREF },
					{ name: creator.name, path: creatorHref(steamId) },
				]}
			/>
			<SoloFrame kicker="Mann Co. map room" testId="creator-page">
				<CreatorPaper
					creator={creator}
					openMaps={creator.maps.filter((_, index) => open[index])}
					openProfile={openProfile === true}
				/>
			</SoloFrame>
		</>
	);
}
