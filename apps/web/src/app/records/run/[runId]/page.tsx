import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { loadRun, runSentence } from "@/lib/share-data";
import { pageMeta } from "@/lib/site";

// The run itself is read in the browser, from the address and the API. The
// server reads it once more, only for the title and the link preview.

type Params = { params: Promise<{ runId: string }> };

// A run id is "<server>:<run>", and Next hands the param over still
// percent-encoded ("%3A"). Decode it once, or every address and API read
// below would be encoded twice.
function decodeParam(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
	const runId = decodeParam((await params).runId);
	const path = `/records/run/${encodeURIComponent(runId)}`;
	const run = await loadRun(runId);
	if (!run) {
		return pageMeta({
			siteCard: false,
			description: "A timed Mann vs. Machine run on Renown, wave by wave.",
			// A run id is "<server>:<run>"; anything else is a made-up address.
			noIndex: !runId.includes(":"),
			path,
			title: "Run report",
		});
	}
	return pageMeta({
		siteCard: false,
		description: runSentence(run),
		path,
		title: `${run.title} run report`,
	});
}

export default async function RecordsRunPage({ params }: Params) {
	const runId = decodeParam((await params).runId);
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Records", path: "/records" },
					{
						name: "Run report",
						path: `/records/run/${encodeURIComponent(runId)}`,
					},
				]}
			/>
			<RenownPortal initialTab="records" />
		</>
	);
}
