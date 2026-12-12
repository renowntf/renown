import type { Metadata } from "next";
import { connection } from "next/server";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

const TITLE = "Live match";

export const metadata: Metadata = pageMeta({
	description:
		"Watch any public Mann vs. Machine match on Renown from above as it happens, 15 seconds behind the game, and follow your own: the wave, the robots left, your squad and your contracts.",
	path: "/live",
	siteCard: false,
	title: TITLE,
});

// The match the signed-in player is in, as it happens, and every public
// match on now (portal/live-screen.tsx). Drawn on each request, like every
// portal page (renown-portal.tsx serverNow).
export default async function LivePage() {
	await connection();
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Live match", path: "/live" },
				]}
			/>
			<RenownPortal heading={TITLE} initialTab="live" serverNow={Date.now()} />
		</>
	);
}
