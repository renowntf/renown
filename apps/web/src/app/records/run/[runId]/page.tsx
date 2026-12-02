import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

// The run itself is read in the browser, from the address and the API.

export const metadata: Metadata = {
	title: "Run report",
};

export default function RecordsRunPage() {
	return <RenownPortal initialTab="records" />;
}
