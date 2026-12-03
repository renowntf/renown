import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description:
		"Your Renown loadout, laid out like Team Fortress 2's own: every class with its weapon slots, spell slots and cosmetics, ready for the next Mann vs. Machine run.",
	noIndex: true,
	path: "/loadout",
	siteCard: false,
	title: "Loadout",
});

export default function LoadoutPage() {
	return <RenownPortal initialTab="loadout" />;
}
