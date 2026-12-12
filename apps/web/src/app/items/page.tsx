import type { Metadata } from "next";
import { connection } from "next/server";

import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

const TITLE = "Items";

export const metadata: Metadata = pageMeta({
	description:
		"Your Renown backpack and Collector's Book: the badges, weapon spells and tokens you earn in Mann vs. Machine, and every item still missing from the book.",
	noIndex: true,
	path: "/items",
	siteCard: false,
	title: TITLE,
});

// Drawn on each request, so the screen itself is in the first HTML at the
// time it is asked for (renown-portal.tsx serverNow).
export default async function ItemsPage() {
	await connection();
	return (
		<RenownPortal
			heading={TITLE}
			initialTab="inventory"
			serverNow={Date.now()}
		/>
	);
}
