"use client";

// The big button of a party member who does not lead: Ready up, and once
// ready the same button to back out. The leader's Find a game waits for it
// (party-ready.ts). Under it, or under the leader's button: the party is in
// the queue without you.

import type { PartyStatus } from "@renown/game-data";

import type { PartyState } from "../use-party";
import { leadsParty, queuedWithoutYou } from "./party-ready";

export function ReadyButton({
	blocked,
	party,
	ready,
}: {
	/** Why the merc cannot queue at all (servers closed, a cooldown). */
	blocked: string | null;
	party: PartyState;
	ready: boolean;
}) {
	const small = ready
		? "Press to back out. The leader starts the queue"
		: "The leader starts the queue once everyone is ready";
	const go = !(ready || blocked);
	return (
		<button
			aria-pressed={ready}
			className={`rn-btn rn-btn--xl ${go ? "rn-btn--go" : ""}`}
			data-testid="ready-button"
			disabled={blocked !== null || party.busy("ready")}
			onClick={() => void party.setReady(!ready)}
			type="button"
		>
			{ready ? "Ready" : "Ready up"}
			<small>{blocked ?? small}</small>
		</button>
	);
}

/** The party is searching, and you are out of it. The leader can still stop
 * it for everyone; a member waits for the next start. */
export function QueuedWithoutYou({
	party,
	status,
}: {
	party: PartyState;
	status: PartyStatus;
}) {
	if (!queuedWithoutYou(status)) {
		return null;
	}
	const leads = leadsParty(status);
	const stopping = party.busy("queue-leave");
	return (
		<>
			<p data-testid="queued-without-you" role="status">
				{leads
					? "Your party is in the queue without you. Find a game starts over with everyone."
					: "Your party is in the queue without you. Ready up for the next start."}
			</p>
			{leads ? (
				<button
					className="rn-btn rn-btn--sm"
					data-testid="queue-stop"
					disabled={stopping}
					onClick={() => void party.cancelQueue()}
					type="button"
				>
					{stopping ? "Stopping" : "Stop queue"}
				</button>
			) : null}
		</>
	);
}
