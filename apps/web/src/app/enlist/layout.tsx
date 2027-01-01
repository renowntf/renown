import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import { PlaySeedProvider } from "@/components/play-seed";
import { enlistWords } from "@/lib/enlist-words";
import { readGateSeed } from "@/lib/play-seed-server";
import { loadSeasonName } from "@/lib/season-name-load";
import { loadPlayOpen } from "@/lib/share-data";
import { pageMeta } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
	const [open, season] = await Promise.all([loadPlayOpen(), loadSeasonName()]);
	const { description, title } = enlistWords(open, season);
	return pageMeta({
		description,
		path: "/enlist",
		siteCard: false,
		title,
	});
}

// Drawn on each request, so the first HTML knows whether the servers are open.
export default async function EnlistLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	await connection();
	return (
		<>
			<PlaySeedProvider seed={await readGateSeed()}>
				{children}
			</PlaySeedProvider>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Enlist", path: "/enlist" },
				]}
			/>
		</>
	);
}
