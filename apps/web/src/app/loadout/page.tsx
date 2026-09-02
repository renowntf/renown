import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

export const metadata: Metadata = {
	title: "Loadout",
};

export default function LoadoutPage() {
	return <RenownPortal initialTab="loadout" />;
}
