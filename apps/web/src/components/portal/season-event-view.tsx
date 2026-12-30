"use client";

// The holiday event's own tab (Smissmas so far): the event's board first,
// with its banner, the Santa hat, its contracts, one slim row to the major
// update page and the shelf of what the event pays, kept apart from the year
// round Contracts. Mounted by portal-screens.tsx while the
// event runs.

import type { PortalSnapshot } from "@renown/game-data";
import { isSmissmasContract } from "@renown/game-data";

import { type PortalRecord, recordFailed } from "../record-state";
import { RecordWait } from "./record-wait";
import { AuthStrip, EmptyState } from "./shared";
import { SmissmasBoard } from "./smissmas-board";

export function SeasonEventView({
	authenticated,
	record,
	snapshot,
}: {
	authenticated: boolean;
	record: PortalRecord;
	snapshot: PortalSnapshot;
}) {
	const running = snapshot.seasonContracts.some(isSmissmasContract);
	return (
		<div className="rn-view">
			{authenticated ? null : <AuthStrip what="track the event's contracts" />}
			{running ? (
				<>
					{authenticated && recordFailed(record.state) ? (
						<RecordWait record={record} />
					) : null}
					<SmissmasBoard
						authenticated={authenticated}
						record={record.state}
						snapshot={snapshot}
					/>
				</>
			) : (
				<NoEvent record={record} />
			)}
		</div>
	);
}

/** Only the API lists the event's contracts, so without its answer nobody can
 * say that no event is running. */
function NoEvent({ record }: { record: PortalRecord }) {
	return record.state === "ready" ? (
		<EmptyState title="No holiday event is running">
			The next one opens here when it starts.
		</EmptyState>
	) : (
		<RecordWait record={record} what="the event" />
	);
}
