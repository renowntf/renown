import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

export const metadata: Metadata = {
	title: "Play",
};

export default function PlayPage() {
	return <RenownPortal initialMode="rift" initialOpen initialTab="portal" />;
}
