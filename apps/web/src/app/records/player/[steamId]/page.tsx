import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { loadPlayer, ordinalWord } from "@/lib/share-data";
import { pageMeta } from "@/lib/site";

// The merc's records are read in the browser, from the address and the API.
// The server reads them once more, only for the title and the link preview.

type Params = { params: Promise<{ steamId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const { steamId } = await params;
	const path = `/records/player/${encodeURIComponent(steamId)}`;
	const player = await loadPlayer(steamId);
	if (!player) {
		return pageMeta({
			siteCard: false,
			description: "A mercenary's personal bests and standing on Renown.",
			// Not a Steam id at all: a made-up address, kept out of search.
			// A real id stays indexable even when the API is down for a moment.
			noIndex: !/^\d{17}$/.test(steamId),
			path,
			title: "Merc records",
		});
	}
	const bests = player.personalBests.length;
	const records = player.personalBests.filter(
		(best) => best.place === 1
	).length;
	const standing = player.ranking
		? `${ordinalWord(player.ranking.place)} in the all-time ranking. `
		: "";
	if (bests === 0) {
		return pageMeta({
			siteCard: false,
			description: `${player.displayName} on Renown: their levels, classes and weapons, and the showcase they keep.`,
			path,
			title: `${player.displayName} on Renown`,
		});
	}
	return pageMeta({
		siteCard: false,
		description: `${player.displayName} on Renown: ${standing}${bests} personal best${bests === 1 ? "" : "s"} and ${records} world record${records === 1 ? "" : "s"} in timed Mann vs. Machine.`,
		path,
		title: `${player.displayName}'s records`,
	});
}

export default async function RecordsPlayerPage({ params }: Params) {
	const { steamId } = await params;
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Records", path: "/records" },
					{
						name: "Merc records",
						path: `/records/player/${encodeURIComponent(steamId)}`,
					},
				]}
			/>
			<RenownPortal initialTab="records" />
		</>
	);
}
