import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

import { loadPassSeason, passDescription } from "./pass-meta";

// The description names the live season's pass length (pass-meta.ts).
export async function generateMetadata(): Promise<Metadata> {
	return pageMeta({
		description: passDescription(await loadPassSeason()),
		path: "/pass",
		siteCard: false,
		title: "Season pass",
	});
}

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
