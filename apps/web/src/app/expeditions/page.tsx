import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description:
		"Expeditions on Renown: endless Team Fortress 2 Mann vs. Machine waves with no bomb. Bank your haul at the RED Teleporter every three waves, or risk it for more.",
	// The same screen as the playlist page, so that page is the one to index.
	path: "/play/expeditions",
	siteCard: false,
	title: "Expeditions, endless MvM",
});

export default function ExpeditionsPage() {
	return <RenownPortal initialOpen initialPlaylist="expeditions" />;
}
