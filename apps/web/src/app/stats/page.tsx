import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

export const metadata: Metadata = {
	title: "Stats",
};

export default function StatsPage() {
	return <RenownPortal initialTab="stats" />;
}
