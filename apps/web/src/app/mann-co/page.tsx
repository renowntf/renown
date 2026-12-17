import type { Metadata } from "next";
import { connection } from "next/server";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

// The Store tab's own address, under the tab's own name (shell/tabs.ts).
const TITLE = "Store";

export const metadata: Metadata = pageMeta({
	description:
		"The Renown Store: cosmetics, taunts and weapon spells for your Mann vs. Machine loadout, never power. Everything is paid with Australium bars you earn in play, never with money.",
	path: "/mann-co",
	siteCard: false,
	title: TITLE,
});

// Drawn on each request, so the screen itself is in the first HTML at the
// time it is asked for (renown-portal.tsx serverNow).
export default async function MannCoPage() {
	await connection();
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Store", path: "/mann-co" },
				]}
			/>
			<RenownPortal heading={TITLE} initialTab="shop" serverNow={Date.now()} />
		</>
	);
}
