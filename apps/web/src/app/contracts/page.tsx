import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description:
		"Daily, weekly and season contracts for Team Fortress 2's Mann vs. Machine on Renown. Destroy robots, clear waves and earn XP, medals and titles.",
	path: "/contracts",
	siteCard: false,
	title: "MvM contracts",
});

export default function ContractsPage() {
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Contracts", path: "/contracts" },
				]}
			/>
			<RenownPortal initialTab="contracts" />
		</>
	);
}
