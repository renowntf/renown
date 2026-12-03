import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description:
		"Renown stats for Mann vs. Machine: season and career leaderboards, the latest timed runs, your achievements and your class mastery across all nine mercs.",
	noIndex: true,
	path: "/stats",
	siteCard: false,
	title: "Stats and leaderboards",
});

export default function StatsPage() {
	return <RenownPortal initialTab="stats" />;
}
