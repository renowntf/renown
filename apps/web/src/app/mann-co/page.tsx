import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

const TITLE = "Mann Co. counter";

export const metadata: Metadata = pageMeta({
	description:
		"The Mann Co. counter on Renown: Halloween weapon spells for your Mann vs. Machine loadout, paid with Spell Shards you earn in play.",
	path: "/mann-co",
	siteCard: false,
	title: TITLE,
});

export default function MannCoPage() {
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Mann Co.", path: "/mann-co" },
				]}
			/>
			<RenownPortal heading={TITLE} initialTab="shop" />
		</>
	);
}
