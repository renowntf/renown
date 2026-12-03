import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	siteCard: false,
	description:
		"Renown's servers are not open yet. Sign in with Steam to hold your place, bank XP before day one and call up your squad.",
	path: "/enlist",
	title: "Enlist for Season 0",
});

export default function EnlistLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return (
		<>
			{children}
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Enlist", path: "/enlist" },
				]}
			/>
		</>
	);
}
