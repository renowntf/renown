"use client";

// What stands where your own progress goes until it has loaded: its shape
// while it is on its way, or why it is not here and another try.

import type { PortalRecord } from "../record-state";
import { SkelLines } from "../skeleton-bars";
import { EmptyState } from "./shared";

export function RecordWait({
	record,
	what = "your progress",
}: {
	record: PortalRecord;
	what?: string;
}) {
	if (record.state === "loading") {
		return (
			<SkelLines
				height={40}
				label={`Fetching ${what}`}
				widths={["100%", "100%", "100%", "60%"]}
			/>
		);
	}
	return (
		<EmptyState
			title={
				record.state === "offline" ? "No connection" : `Could not load ${what}`
			}
		>
			<button
				className="rn-btn rn-btn--sm"
				onClick={record.retry}
				type="button"
			>
				Try again
			</button>
		</EmptyState>
	);
}
