import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

import { loadPassSeason, passDescription } from "./pass-meta";

const TITLE = "Season pass";

// The Pass tab's own address. The season its description names is read
// again every hour.
export const revalidate = 3600;

// The description names the live season's pass length (pass-meta.ts).
export async function generateMetadata(): Promise<Metadata> {
	return pageMeta({
		description: passDescription(await loadPassSeason()),
		path: "/pass",
		siteCard: false,
		title: TITLE,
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
			<RenownPortal heading={TITLE} initialTab="pass" />
		</>
	);
}
