import type { Metadata } from "next";

import RenownPortal from "@/components/renown-portal";

export const metadata: Metadata = {
	title: "renown.tf - Portal",
};

export default function Page() {
	return <RenownPortal />;
}
