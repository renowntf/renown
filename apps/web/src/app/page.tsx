import { DEFAULT_PLAYLIST_ID } from "@renown/game-data";
import type { Metadata } from "next";

import { GameJsonLd } from "@/components/json-ld";
import { lobbyPhoto } from "@/components/map-photos";
import RenownPortal from "@/components/renown-portal";
import {
	pageMeta,
	SITE_DESCRIPTION,
	SITE_NAME,
	SITE_TAGLINE,
} from "@/lib/site";

const TITLE = `${SITE_NAME}: ${SITE_TAGLINE}`;

// The lobby's photograph follows the week's missions, so the page is drawn
// again every hour.
export const revalidate = 3600;

export const metadata: Metadata = {
	...pageMeta({
		description: SITE_DESCRIPTION,
		path: "/",
		shareTitle: SITE_NAME,
		title: SITE_NAME,
	}),
	title: { absolute: SITE_NAME },
};

export default function Page() {
	return (
		<>
			<GameJsonLd />
			<RenownPortal
				heading={TITLE}
				lobbyPhoto={lobbyPhoto(DEFAULT_PLAYLIST_ID, new Date())}
			/>
		</>
	);
}
