"use client";

// The first few of the player's contracts, as paper slips with their pay:
// on the mission board and in the home lobby's "Today" column.

import {
	contractBars,
	type LiveMatch,
	type PortalSnapshot,
} from "@renown/game-data";

import { objectiveLine, progressLine } from "../playlist-data";
import { SlipPay } from "./contract-pay";
import { EmptyState, Meter } from "./shared";

export function BoardContracts({
	authenticated,
	limit = 4,
	live,
	snapshot,
}: {
	authenticated: boolean;
	/** How many contracts to list. */
	limit?: number;
	live: LiveMatch | null;
	snapshot: PortalSnapshot;
}) {
	// During a match the server's report is newer than the saved profile, so
	// this list must not show an older number than the live board above it.
	const liveProgress = new Map(
		live?.contracts.map((entry) => [entry.id, entry.progress])
	);
	const contracts = snapshot.seasonContracts
		.slice(0, limit)
		.map((contract) => ({
			...contract,
			progress: Math.min(
				contract.goal,
				Math.max(contract.progress, liveProgress.get(contract.id) ?? 0)
			),
		}));
	if (contracts.length === 0) {
		return <EmptyState title="No contracts posted" />;
	}
	return (
		<ul className="rn-slips">
			{contracts.map((contract) => {
				const done = authenticated && contract.progress >= contract.goal;
				return (
					<li className={`rn-slip ${done ? "is-done" : ""}`} key={contract.id}>
						<div className="rn-slip__body">
							<b>{contract.title}</b>
							{authenticated ? (
								<Meter max={contract.goal} value={contract.progress} />
							) : null}
							<small>
								{authenticated
									? progressLine(contract)
									: objectiveLine(contract)}
							</small>
						</div>
						<SlipPay
							bars={contractBars(contract)}
							reward={contract.reward}
						/>
						{done ? <span className="rn-stamp">Paid</span> : null}
					</li>
				);
			})}
		</ul>
	);
}
