import type { Metadata } from "next";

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

export default function ItemsPage() {
	return <RenownPortal heading={TITLE} initialTab="inventory" />;
}
