import type { Metadata } from "next";
import { connection } from "next/server";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { WatchSeedProvider } from "@/components/watch-seed";
import { pageMeta } from "@/lib/site";
import { readWatchSeed } from "@/lib/watch-seed-server";

const TITLE = "Live match";

export const metadata: Metadata = pageMeta({
	description:
		"Watch any public Mann vs. Machine match on Renown from above in real time, and follow your own: the wave, the robots left, your squad and your contracts.",
	path: "/live",
	siteCard: false,
	title: TITLE,
});

// The match the signed-in player is in, as it happens, and every public
// match on now (portal/live-screen.tsx). Drawn on each request, like every
// portal page (renown-portal.tsx serverNow), with the public matches in it.
export default async function LivePage() {
	await connection();
	const list = await readWatchSeed();
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Live match", path: "/live" },
				]}
			/>
			<WatchSeedProvider list={list}>
				<RenownPortal
					heading={TITLE}
					initialTab="live"
					serverNow={Date.now()}
				/>
			</WatchSeedProvider>
		</>
	);
}
