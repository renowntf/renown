import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description:
		"Your Renown locker: hats, paints, titles, frames and profile effects for your Mann vs. Machine merc, earned with metal from play. Nothing here changes a fight.",
	noIndex: true,
	path: "/locker",
	siteCard: false,
	title: "Locker",
});

export default function LockerPage() {
	return <RenownPortal initialTab="loadout" />;
}
