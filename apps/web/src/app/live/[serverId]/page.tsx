import type { Metadata } from "next";
import { connection } from "next/server";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

// One public match on the watch page: the map from above with its mercs and
// robots, on a short delay (portal/live-screen.tsx reads the server from the
// address). A match that ended shows the list of live matches instead.

type Params = { params: Promise<{ serverId: string }> };

const TITLE = "Watch a live match";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const { serverId } = await params;
	return pageMeta({
		description:
			"Watch a Renown Mann vs. Machine match from above as it happens: the mercs, the robots, the bomb and the wave.",
		// A match lasts an hour at most: nothing here is worth indexing.
		noIndex: true,
		path: `/live/${encodeURIComponent(serverId)}`,
		siteCard: false,
		title: TITLE,
	});
}

export default async function WatchMatchPage({ params }: Params) {
	await connection();
	const { serverId } = await params;
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Live match", path: "/live" },
					{ name: TITLE, path: `/live/${encodeURIComponent(serverId)}` },
				]}
			/>
			<RenownPortal heading={TITLE} initialTab="live" serverNow={Date.now()} />
		</>
	);
}
