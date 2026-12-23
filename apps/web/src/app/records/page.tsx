import type { Metadata } from "next";
import { connection } from "next/server";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import { RecordsSeedProvider } from "@/components/records-seed";
import RenownPortal from "@/components/renown-portal";
import { readRecordsSeed } from "@/lib/records-seed-server";
import { pageMeta } from "@/lib/site";

const TITLE = "Records";

export const metadata: Metadata = pageMeta({
	siteCard: false,
	description:
		"World records, season records and personal bests for every timed Mann vs. Machine mission on Renown.",
	path: "/records",
	title: TITLE,
});

type Query = Record<string, string | string[] | undefined>;

/** The page's own address with its query, first value of each name. */
function addressOf(query: Query): string {
	const params = new URLSearchParams();
	for (const [name, value] of Object.entries(query)) {
		const first = Array.isArray(value) ? value[0] : value;
		if (first !== undefined) {
			params.set(name, first);
		}
	}
	const search = params.toString();
	return search ? `/records?${search}` : "/records";
}

// Drawn on each request, so the mission cards are in the first HTML with the
// photo of the first one, the page's largest paint (records-seed.tsx).
export default async function RecordsPage({
	searchParams,
}: {
	searchParams: Promise<Query>;
}) {
	await connection();
	const [query, answers] = await Promise.all([searchParams, readRecordsSeed()]);
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Records", path: "/records" },
				]}
			/>
			<RecordsSeedProvider answers={answers}>
				<RenownPortal
					heading={TITLE}
					initialTab="records"
					recordsAddress={addressOf(query)}
					serverNow={Date.now()}
				/>
			</RecordsSeedProvider>
		</>
	);
}
