"use client";

// The holiday event's own tab (Smissmas so far): its board of contracts, the
// Santa hat and the shelf of what the event pays, kept apart from the year
// round Contracts. Mounted by portal-screens.tsx while the event runs.

import type { PortalSnapshot } from "@renown/game-data";
import { isSmissmasContract } from "@renown/game-data";
import Link from "next/link";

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
			{authenticated ? null : <AuthStrip what="track the event's contracts" />}
			{running ? (
				<>
					<SmissmasBoard authenticated={authenticated} snapshot={snapshot} />
					<p className="xm-board__more">
						<Link className="rn-btn rn-btn--sm" href="/season-0#smissmas">
							Read the Smissmas update
						</Link>
					</p>
				</>
			) : (
				<EmptyState title="No holiday event is running">
					The next one opens here when it starts.
				</EmptyState>
			)}
		</div>
	);
}
