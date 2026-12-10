import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

const TITLE = "Smissmas event";

export const metadata: Metadata = pageMeta({
	description:
		"Renown's holiday event for TF2's Mann vs. Machine: Smissmas contracts, the Santa hat and every reward the event pays. Earned in play, never sold.",
	path: "/event",
	siteCard: false,
	title: TITLE,
});

export default function EventPage() {
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Smissmas", path: "/event" },
				]}
			/>
			<RenownPortal heading={TITLE} initialTab="season" />
		</>
	);
}
