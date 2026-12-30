import {
	CREATORS_HREF,
	type CreatorCount,
	parseCreatorsAnswer,
	WORKSHOP_CREATORS,
} from "@renown/game-data";
import type { Metadata } from "next";
import { connection } from "next/server";

import { CreatorsPaper } from "@/components/creators/creators-paper";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { SoloFrame } from "@/components/portal/solo-frame";
import { readApi } from "@/lib/server-api";
import { pageMeta } from "@/lib/site";

const TITLE = "Workshop creators";

export const metadata: Metadata = pageMeta({
	description:
		"The people behind the Steam Workshop maps and missions on Renown, and how to submit your own.",
	path: CREATORS_HREF,
	title: TITLE,
});

/** The catalog's own creators, for when the API does not answer. */
const fromCatalog = (): CreatorCount[] =>
	WORKSHOP_CREATORS.map(({ maps, missions, name, steamId }) => ({
		avatar: null,
		items: 0,
		maps: maps.length,
		missions: missions.length,
		name,
		steamId,
	}));

// Drawn on each request, as the portal pages are: a copy made while the site
// is built has no pictures, and the first visitor after a release got it. The
// API's answer itself is kept for a minute.
export default async function CreatorsPage() {
	await connection();
	const answer = await readApi("/api/renown/creators", parseCreatorsAnswer, {
		revalidateSeconds: 60,
	});
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: TITLE, path: CREATORS_HREF },
				]}
			/>
			<SoloFrame kicker="Mann Co. map room" testId="creators-page">
				<CreatorsPaper creators={answer?.creators ?? fromCatalog()} />
			</SoloFrame>
		</>
	);
}
