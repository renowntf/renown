import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

const TITLE = "Stats and leaderboards";

export const metadata: Metadata = pageMeta({
	description:
		"Renown stats for Mann vs. Machine: season and career leaderboards, the latest timed runs, your achievements and your class mastery across all nine mercs.",
	noIndex: true,
	path: "/stats",
	siteCard: false,
	title: TITLE,
});

export default function StatsPage() {
	return <RenownPortal heading={TITLE} initialTab="stats" />;
}
