import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

const TITLE = "Records";

export const metadata: Metadata = pageMeta({
	siteCard: false,
	description:
		"World records, season records and personal bests for every timed Mann vs. Machine mission on Renown.",
	path: "/records",
	title: TITLE,
});

export default function RecordsPage() {
	// The boards come from the API in the browser, so there is no list of
	// them here; only the trail.
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Records", path: "/records" },
				]}
			/>
			<RenownPortal heading={TITLE} initialTab="records" />
		</>
	);
}
