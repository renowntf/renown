import type { Metadata } from "next";
import { connection } from "next/server";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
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
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Contracts", path: "/contracts" },
				]}
			/>
			<RenownPortal
				heading={TITLE}
				initialTab="contracts"
				serverNow={Date.now()}
			/>
		</>
	);
}
