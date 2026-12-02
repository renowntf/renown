"use client";

// What stands where the Play button was, for a merc signed in with Steam once
// the servers are open: "Find a game" queues the whole party for the missions
// it picked. Then the queue shows how far it got, and at the end a big Join
// button that opens TF2 on the server holding the party's slots.

import type { PartyStatus, PlaylistState } from "@renown/game-data";
import { resolveSelection } from "@renown/game-data";
import { useState } from "react";
import { toast } from "sonner";

import {
	findPickEntry,
	isPartyLeader,
	partyMembers,
	pickableIds,
	pickGroups,
	QUEUE_STAGES,
	queueAnnouncement,
	queueStageLines,
	queueSummary,
} from "../party-view";
import { playSound } from "../sound";
import type { PartyState } from "../use-party";

import "../../styles/party.css";

/** A zero-width space: an invisible place a long word may wrap. */
const WRAP_HERE = String.fromCodePoint(0x20_0b);

function QueueStatus({
	now,
	party,
	playlists,
	status,
}: {
	now: number;
	party: PartyState;
	playlists: readonly PlaylistState[];
	status: PartyStatus & { queue: NonNullable<PartyStatus["queue"]> };
}) {
	const [launched, setLaunched] = useState<string | null>(null);
	const queue = status.queue;
	const entry = findPickEntry(
		pickGroups(playlists),
		queue.match?.entryId ?? null
	);
	const title = entry?.title ?? null;
	const lines = queueStageLines(queue, status.generatedAt, now, title);
	const stageIndex = QUEUE_STAGES.findIndex(
		(stage) => stage.id === queue.stage
	);
	const address = queue.stage === "ready" ? queue.match?.connectAddress : null;

	function launch(connectAddress: string) {
		playSound("join");
		setLaunched(connectAddress);
		toast.success(
			`Opening TF2 to join ${queue.match?.label || "your party's server"}`
		);
		window.location.href = `steam://connect/${connectAddress}`;
	}

	return (
		<div className="pt-queue pl-go" data-testid="play-action">
			<div className={`pt-stage is-${queue.stage}`}>
				<p
					aria-atomic="true"
					aria-live="polite"
					className="sr-only"
					role="status"
				>
					{queueAnnouncement(queue, title)}
				</p>
				{/* A name like Ctrl+Alt+Destruction may wrap after each "+". */}
				<b aria-hidden="true">{lines.title.replaceAll("+", `+${WRAP_HERE}`)}</b>
				<span aria-hidden="true">{lines.detail}</span>
				{queue.match?.label &&
				queue.stage !== "searching" &&
				!lines.title.includes(queue.match.label) ? (
					<small>{queue.match.label}</small>
				) : null}
				<ol aria-label="Queue stages" className="pt-lamps">
					{QUEUE_STAGES.map((stage, index) => (
						<li
							aria-current={index === stageIndex ? "step" : undefined}
							className={
								index < stageIndex
									? "is-done"
									: index === stageIndex
										? "is-on"
										: ""
							}
							key={stage.id}
						>
							{stage.label}
						</li>
					))}
				</ol>
			</div>

			{address ? (
				<button
					className="rn-btn rn-btn--go rn-btn--xl pt-join"
					data-testid="play-button"
					onClick={() => launch(address)}
					type="button"
				>
					{launched === address ? "Launching" : "Join"}
					<small>{lines.detail}</small>
				</button>
			) : null}
			{address && launched === address ? (
				<p>
					{`Nothing opened? Start Steam, or type "connect ${address}" in the TF2 console.`}
				</p>
			) : null}

			<button
				className="rn-btn rn-btn--sm rn-btn--red"
				disabled={party.busy("queue-leave")}
				onClick={() => void party.cancelQueue()}
				type="button"
			>
				{party.busy("queue-leave") ? "Leaving the queue" : "Cancel"}
			</button>
			<p>Cancel takes the whole party out of the queue.</p>
		</div>
	);
}

export function QueueAction({
	now,
	party,
	playlists,
}: {
	now: number;
	party: PartyState;
	playlists: readonly PlaylistState[];
}) {
	const status = party.status;
	if (!status) {
		return null;
	}
	if (status.queue) {
		return (
			<QueueStatus
				now={now}
				party={party}
				playlists={playlists}
				status={{ ...status, queue: status.queue }}
			/>
		);
	}
	const members = partyMembers(status);
	const available = pickableIds(pickGroups(playlists));
	const resolved = resolveSelection(
		party.selection,
		available,
		members.map((member) => member.cleared)
	);
	const summary = queueSummary(party.selection, resolved, available.length);
	const leader = isPartyLeader(status);
	const starting = party.busy("queue");
	let small = summary.title;
	if (!status.open) {
		small = "The queue opens with the servers";
	} else if (!leader) {
		small = "The party leader starts the queue";
	} else if (starting) {
		small = "Joining the queue";
	}
	const away = members.filter((member) => member.away && !member.you);

	return (
		<div className="pt-queue pl-go" data-testid="play-action">
			<button
				className={`rn-btn rn-btn--xl ${status.open && leader ? "rn-btn--go" : ""}`}
				data-testid="queue-button"
				disabled={!(status.open && leader) || starting}
				onClick={() => void party.queue()}
				type="button"
			>
				Find a game
				<small>{small}</small>
			</button>
			<p>
				{summary.detail}
				{members.length > 1 ? ` · ${members.length} mercs queue together` : ""}
			</p>
			{away.length > 0 ? (
				<p>
					{away.map((member) => member.displayName).join(", ")}{" "}
					{away.length === 1 ? "looks" : "look"} away.
				</p>
			) : null}
			<button
				className="rn-btn rn-btn--sm"
				onClick={() => party.openPanel("picker")}
				type="button"
			>
				{leader ? "Pick missions" : "See missions"}
			</button>
		</div>
	);
}
