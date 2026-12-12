import type { Metadata } from "next";
import { connection } from "next/server";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { pageMeta } from "@/lib/site";

import { loadPassSeason, passDescription } from "./pass-meta";

const TITLE = "Season pass";

// The Pass tab's own address. The description names the live season's pass
// length, read through the API cache (pass-meta.ts).
export async function generateMetadata(): Promise<Metadata> {
	return pageMeta({
		description: passDescription(await loadPassSeason()),
		path: "/pass",
		siteCard: false,
		title: TITLE,
	});
}

// Drawn on each request, so the screen itself is in the first HTML at the
// time it is asked for (renown-portal.tsx serverNow).
export default async function PassPage() {
	await connection();
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Season pass", path: "/pass" },
				]}
			/>
			<RenownPortal heading={TITLE} initialTab="pass" serverNow={Date.now()} />
		</>
	);
}
