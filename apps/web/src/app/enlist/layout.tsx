import { DEFAULT_SEASON_PARTS } from "@renown/game-data";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: `Enlist for Renown ${DEFAULT_SEASON_PARTS.season}, co-op MvM for TF2: sign in with Steam to hold your place, earn XP and call up your squad.`,
	path: "/enlist",
	siteCard: false,
	title: `Enlist for ${DEFAULT_SEASON_PARTS.season}`,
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
