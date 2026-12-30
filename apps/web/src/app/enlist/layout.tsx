import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { loadSeasonName } from "@/lib/season-name-load";
import { pageMeta } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
	const season = await loadSeasonName();
	return pageMeta({
		description: `Enlist for Renown ${season}, co-op MvM for TF2: sign in with Steam to hold your place, earn XP and call up your squad.`,
		path: "/enlist",
		siteCard: false,
		title: `Enlist for ${season}`,
	});
}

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
