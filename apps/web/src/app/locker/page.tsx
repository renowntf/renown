import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

// The old address of the Loadout's cosmetics shelves. It opens the Loadout,
// which moves the address to /loadout#<kind> (loadout-view-page.ts), so old
// links from notifications, Discord and bookmarks still land.
export const metadata: Metadata = pageMeta({
	description:
		"Your Renown loadout: hats, paints, titles, frames and profile effects for your Mann vs. Machine merc, earned with metal from play. Nothing here changes a fight.",
	noIndex: true,
	path: "/loadout",
	siteCard: false,
	title: "Loadout",
});

export default function LockerPage() {
	return <RenownPortal initialTab="loadout" />;
}
