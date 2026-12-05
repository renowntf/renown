import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description:
		"Renown's holiday event for Team Fortress 2's Mann vs. Machine: Smissmas contracts, the Santa hat and every reward the event pays. Earned in play, never sold.",
	path: "/event",
	siteCard: false,
	title: "Smissmas event",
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
			<RenownPortal initialTab="season" />
		</>
	);
}
