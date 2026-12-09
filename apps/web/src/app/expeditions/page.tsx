import { playlistPage } from "@renown/game-data";
import type { Metadata } from "next";

import { opensMissionPicker } from "@/components/portal/portal-routes";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description:
		"Expeditions on Renown: endless Team Fortress 2 Mann vs. Machine waves with no bomb. Bank your haul at the RED Teleporter every three waves, or risk it for more.",
	// The same screen as the playlist page, so that page is the one to index.
	path: playlistPage("expeditions"),
	siteCard: false,
	title: "Expeditions, endless MvM",
});

export default function ExpeditionsPage() {
	// The lobby with Expeditions chosen, as /play/expeditions shows it.
	return (
		<RenownPortal
			initialPicker={opensMissionPicker("expeditions")}
			initialPlaylist="expeditions"
		/>
	);
}
