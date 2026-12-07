import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

// The wall of every map: the way in to each map's profile
// (/records/map/[mapId]). The portal reads the address and opens Records on
// its Maps view.

export const metadata: Metadata = pageMeta({
	description:
		"Every Mann vs. Machine map on Renown: Valve's own, the Steam Workshop's and the stock maps of Attack on Teufort. Each has a profile with its missions, its robots and its fastest clears.",
	path: "/records/map",
	siteCard: false,
	title: "Maps",
});

export default function RecordsMapsPage() {
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Records", path: "/records" },
					{ name: "Maps", path: "/records/map" },
				]}
			/>
			<RenownPortal initialTab="records" />
		</>
	);
}
