import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

export const metadata: Metadata = {
	title: "Items",
};

export default function ItemsPage() {
	return <RenownPortal initialTab="inventory" />;
}
