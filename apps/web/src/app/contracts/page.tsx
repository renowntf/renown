import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

export const metadata: Metadata = {
	title: "Contracts",
};

export default function ContractsPage() {
	return <RenownPortal initialTab="contracts" />;
}
