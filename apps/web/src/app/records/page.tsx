import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

export const metadata: Metadata = {
	description:
		"World records, season records and personal bests for every timed Mann vs. Machine mission on Renown.",
	title: "Records",
};

export default function RecordsPage() {
	return <RenownPortal initialTab="records" />;
}
