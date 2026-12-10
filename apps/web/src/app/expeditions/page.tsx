import { playlistPage } from "@renown/game-data";
import type { Metadata } from "next";

import { lobbyPhoto } from "@/components/map-photos";
import { opensMissionPicker } from "@/components/portal/portal-routes";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

const TITLE = "Expeditions, endless MvM";

// The lobby's photograph follows the week's missions (app/page.tsx).
export const revalidate = 3600;

export const metadata: Metadata = pageMeta({
	description:
		"Expeditions on Renown: endless TF2 Mann vs. Machine waves with no bomb. Bank your haul at the RED Teleporter every three waves, or risk it for more.",
	// The same screen as the playlist page, so that page is the one to index.
	path: playlistPage("expeditions"),
	siteCard: false,
	title: TITLE,
});

export default function ExpeditionsPage() {
	// The lobby with Expeditions chosen, as /play/expeditions shows it.
	return (
		<RenownPortal
			heading={TITLE}
			initialPicker={opensMissionPicker("expeditions")}
			initialPlaylist="expeditions"
			lobbyPhoto={lobbyPhoto("expeditions", new Date())}
		/>
	);
}
