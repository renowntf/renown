import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

// The merc's records are read in the browser, from the address and the API.

export const metadata: Metadata = {
	title: "Merc records",
};

export default function RecordsPlayerPage() {
	return <RenownPortal initialTab="records" />;
}
