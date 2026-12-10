import { DEFAULT_PLAYLIST_ID } from "@renown/game-data";
import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import { lobbyPhoto } from "@/components/map-photos";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

import { loadPassSeason, passDescription } from "./pass-meta";

const TITLE = "Season pass";

// The lobby's photograph follows the week's missions (app/page.tsx).
export const revalidate = 3600;

// The description names the live season's pass length (pass-meta.ts).
export async function generateMetadata(): Promise<Metadata> {
	return pageMeta({
		description: passDescription(await loadPassSeason()),
		path: "/pass",
		siteCard: false,
		title: TITLE,
	});
}

export default function PassPage() {
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Season pass", path: "/pass" },
				]}
			/>
			<RenownPortal
				heading={TITLE}
				initialPass="season"
				lobbyPhoto={lobbyPhoto(DEFAULT_PLAYLIST_ID, new Date())}
			/>
		</>
	);
}
