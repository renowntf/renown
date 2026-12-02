import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

// A map's profile, read in the browser from the address and the API.

export const metadata: Metadata = {
	title: "Map profile",
};

export default function RecordsMapPage() {
	return <RenownPortal initialTab="records" />;
}
