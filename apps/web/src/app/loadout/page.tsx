import type { Metadata } from "next";
import { connection } from "next/server";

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

// Drawn on each request, so the screen itself is in the first HTML at the
// time it is asked for (renown-portal.tsx serverNow).
export default async function LoadoutPage() {
	await connection();
	return (
		<RenownPortal
			heading={TITLE}
			initialTab="loadout"
			serverNow={Date.now()}
		/>
	);
}
