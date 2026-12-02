import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

// The board itself is read in the browser, from the address and the API.

export const metadata: Metadata = {
	title: "Mission records",
};

export default function RecordsBoardPage() {
	return <RenownPortal initialTab="records" />;
}
