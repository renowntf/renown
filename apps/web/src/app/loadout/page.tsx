import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

const TITLE = "Loadout";

export const metadata: Metadata = pageMeta({
	description:
		"Your Renown loadout, laid out like TF2's own: every class with its weapon slots, spell slots and cosmetics, ready for the next Mann vs. Machine run.",
	noIndex: true,
	path: "/loadout",
	siteCard: false,
	title: TITLE,
});

export default function LoadoutPage() {
	return <RenownPortal heading={TITLE} initialTab="loadout" />;
}
