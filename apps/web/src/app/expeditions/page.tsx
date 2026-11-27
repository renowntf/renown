import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

export const metadata: Metadata = {
	title: "Expeditions",
};

export default function ExpeditionsPage() {
	return <RenownPortal initialOpen initialPlaylist="expeditions" />;
}
