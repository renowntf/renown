import type { Metadata } from "next";

import { CommunityView } from "@/components/community/community-view";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { pageMeta } from "@/lib/site";

// The community goal page: the boss the whole community fights, its health
// bar, this week's orders, the vote, the feed and the rewards
// (components/community). The API computes the fight; the page shows it.

export const metadata: Metadata = pageMeta({
	description:
		"The Renown community goal: one giant robot that every Mann vs. Machine merc fights together. Its health, this week's orders, the weekly vote and the rewards.",
	path: "/community",
	title: "Community goal",
});

export default function CommunityPage() {
	return (
		<main className="cg-page">
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Community goal", path: "/community" },
				]}
			/>
			<a className="cg-page__back" href="/">
				Back to Renown
			</a>
			<CommunityView />
		</main>
	);
}
