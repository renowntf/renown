import type { Metadata } from "next";

import { SoloFrame } from "@/components/portal/solo-frame";
import { ReportForm } from "@/components/trace/report-form";
import { ERROR_ID, MATCH_ID } from "@/lib/trace/trace-trail";

// Report a problem: what went wrong, in the player's words, sent to staff
// with the ids that lead to it (components/trace/report-form.tsx). An error
// screen links here with ?error=, a match page with ?match=.

export const metadata: Metadata = {
	description: "Tell Renown's staff what went wrong.",
	robots: { follow: false, index: false },
	title: "Report a problem",
};

// Error ids are upper case, match ids (the run ids of the game servers)
// lower case.
function idOf(
	value: string | string[] | undefined,
	pattern: RegExp,
	upper: boolean
) {
	const text = (Array.isArray(value) ? value[0] : value)?.trim();
	const id = upper ? text?.toUpperCase() : text?.toLowerCase();
	return id && pattern.test(id) ? id : null;
}

export default async function ReportPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const params = await searchParams;
	return (
		<SoloFrame kicker="Mann Co. complaints desk" testId="report-page">
			<ReportForm
				errorId={idOf(params.error, ERROR_ID, true)}
				matchId={idOf(params.match, MATCH_ID, false)}
			/>
		</SoloFrame>
	);
}
