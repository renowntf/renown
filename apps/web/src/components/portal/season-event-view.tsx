"use client";

// The holiday event's own tab (Smissmas so far): first the way to the major
// update page, at the top under the nav, then the event's board of
// contracts, the Santa hat and the shelf of what the event pays, kept apart
// from the year round Contracts. Mounted by portal-screens.tsx while the
// event runs.

import type { PortalSnapshot } from "@renown/game-data";
import { isSmissmasContract } from "@renown/game-data";

import { SeasonUpdateCard } from "./season-update-card";
import { AuthStrip, EmptyState } from "./shared";
import { SmissmasBoard } from "./smissmas-board";

export function SeasonEventView({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	const running = snapshot.seasonContracts.some(isSmissmasContract);
	return (
		<div className="rn-view">
			{running ? <SeasonUpdateCard season={snapshot.season} /> : null}
			{authenticated ? null : <AuthStrip what="track the event's contracts" />}
			{running ? (
				<SmissmasBoard authenticated={authenticated} snapshot={snapshot} />
			) : (
				<EmptyState title="No holiday event is running">
					The next one opens here when it starts.
				</EmptyState>
			)}
		</div>
	);
}
