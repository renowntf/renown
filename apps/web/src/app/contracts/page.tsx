import type { Metadata } from "next";
import { connection } from "next/server";

import { GoalsSeedProvider } from "@/components/community/goals-seed";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { readGoalsSeed } from "@/lib/goals-seed-server";
import { pageMeta } from "@/lib/site";

const TITLE = "MvM contracts";

export const metadata: Metadata = pageMeta({
	description:
		"Daily, weekly and season contracts for Team Fortress 2's Mann vs. Machine on Renown. Destroy robots, clear waves and earn XP, medals and titles.",
	path: "/contracts",
	siteCard: false,
	title: TITLE,
});

// Drawn on each request, so the screen itself is in the first HTML at the
// time it is asked for (renown-portal.tsx serverNow).
export default async function ContractsPage() {
	await connection();
	// The boss card in the first HTML (community/goals-seed.tsx).
	const goals = await readGoalsSeed();
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Contracts", path: "/contracts" },
				]}
			/>
			<GoalsSeedProvider goals={goals}>
				<RenownPortal
					heading={TITLE}
					initialTab="contracts"
					serverNow={Date.now()}
				/>
			</GoalsSeedProvider>
		</>
	);
}
