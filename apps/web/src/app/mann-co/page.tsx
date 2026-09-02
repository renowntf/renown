import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

export const metadata: Metadata = {
	title: "Mann Co.",
};

export default function MannCoPage() {
	return <RenownPortal initialTab="shop" />;
}
