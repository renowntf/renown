import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description:
		"The Renown season pass: fifty levels a month of Mann vs. Machine, a reward on every level and a headline reward at level 50. Free rewards are earned by playing.",
	path: "/pass",
	siteCard: false,
	title: "Season pass",
});

export default function PassPage() {
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Season pass", path: "/pass" },
				]}
			/>
			<RenownPortal initialPass="season" />
		</>
	);
}
