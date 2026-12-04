"use client";

// What stands where the Play button was, for a merc signed in with Steam once
// the servers are open: "Find a game" queues the whole party for the missions
// it picked. Then the queue shows how far it got, and at the end a big Join
// button that opens TF2 on the server holding the party's slots.

import type {
	PartyRejoin,
	PartyStatus,
	PlaylistState,
} from "@renown/game-data";
import { missionSuggestions, resolveSelection } from "@renown/game-data";
import { useState } from "react";

import { entriesPlaylistIds, fleetBusyNote } from "../fleet-busy";
import { launchGame } from "../launch";
import {
	findPickEntry,
	formatWait,
	isPartyLeader,
	partyMembers,
	pickableIds,
	pickGroups,
	QUEUE_STAGES,
	queueAnnouncement,
	queueStageLines,
	queueSummary,
} from "../party-view";
import type { PartyState } from "../use-party";
import { PingLimitLine } from "./ping-limit-line";
import {
	ConductNote,
	cooldownButtonLine,
	cooldownEnd,
	DeclineWarning,
} from "./queue-conduct";
import { ServerPing } from "./region-ping";

import "../../styles/party.css";
import "../../styles/party-wants.css";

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
	const busyNote =
		queue.stage === "searching"
			? fleetBusyNote(status.lobby, entriesPlaylistIds(queue.entryIds), true)
			: null;

	function launch(connectAddress: string) {
		setLaunched(connectAddress);
		launchGame({
			connectAddress,
			entryTitle: title,
			label: queue.match?.label || "your party's server",
			mapId: entry?.mapId,
		});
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
				{lines.detail ? <span aria-hidden="true">{lines.detail}</span> : null}
				{queue.match?.label &&
				queue.stage !== "searching" &&
				!lines.title.includes(queue.match.label) ? (
					<small>{queue.match.label}</small>
				) : null}
				{queue.match ? (
					<ServerPing
						location={queue.match.location}
						pingUrl={queue.match.pingUrl}
					/>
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
				</button>
			) : null}
			{address && launched === address ? (
				<p>
					{`Nothing opened? Start Steam, or type "connect ${address}" in the TF2 console.`}
				</p>
			) : null}

			{queue.pingBlock ? (
				<p className="mm-block" data-testid="ping-block" role="note">
					{queue.pingBlock}
				</p>
			) : null}
			{busyNote ? (
				<p data-testid="fleet-busy" role="note">
					{busyNote}
				</p>
			) : null}
			<PingLimitLine enabled />
			{queue.stage === "ready" ? <DeclineWarning /> : null}

			<button
				className="rn-btn rn-btn--sm rn-btn--red"
				disabled={party.busy("queue-leave")}
				onClick={() => void party.cancelQueue()}
				type="button"
			>
				{party.busy("queue-leave") ? "Leaving the queue" : "Cancel"}
			</button>
		</div>
	);
}

/**
 * The way back to the team the merc plays with. A merc who drops out of a run
 * (a crash, a lost connection) keeps their seat for 3 minutes, and when a run
 * ends the server holds a slot for each of its mercs for a few minutes; a merc
 * who dropped out (a crash, the map change, a look at the website) sees it here.
 */
function RejoinCrew({
	now,
	playlists,
	rejoin,
}: {
	now: number;
	playlists: readonly PlaylistState[];
	rejoin: PartyRejoin;
}) {
	const [launched, setLaunched] = useState(false);
	const left = (Date.parse(rejoin.expiresAt) - now) / 1000;
	if (!(left > 0)) {
		return null;
	}
	const title =
		findPickEntry(pickGroups(playlists), rejoin.entryId)?.title ?? null;

	function launch() {
		setLaunched(true);
		launchGame({
			connectAddress: rejoin.connectAddress,
			entryTitle: title,
			label: rejoin.label,
			verb: "rejoin",
		});
	}

	return (
		<>
			<div className="pt-stage is-ready pt-rejoin">
				<p className="sr-only" role="status">
					{`Your team is still on ${rejoin.label}. Your slot is held.`}
				</p>
				<b aria-hidden="true">Your team is waiting</b>
				<span aria-hidden="true">{`Slot held for ${formatWait(left)}`}</span>
				<small>{title ? `${title} on ${rejoin.label}` : rejoin.label}</small>
				<ServerPing location={rejoin.location} pingUrl={rejoin.pingUrl} />
			</div>
			<button
				className="rn-btn rn-btn--go rn-btn--xl pt-join"
				data-testid="rejoin-button"
				onClick={launch}
				type="button"
			>
				{launched ? "Launching" : "Rejoin your team"}
			</button>
			{launched ? (
				<p>
					{`Nothing opened? Start Steam, or type "connect ${rejoin.connectAddress}" in the TF2 console.`}
				</p>
			) : null}
		</>
	);
}

/** Brings the mission board, the party's picker, into view on its own page. */
function scrollToBoard() {
	document
		.querySelector('[data-testid="mission-board"]')
		?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function QueueAction({
	now,
	onPickMissions,
	party,
	playlists,
}: {
	now: number;
	/** Opens the mission board, where the party picks. Missing on the board
	 * itself: the button scrolls to the stamps. */
	onPickMissions?: () => void;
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
	const available = pickableIds(pickGroups(playlists, members.length));
	const resolved = resolveSelection(
		party.selection,
		available,
		members.map((member) => member.cleared)
	);
	const summary = queueSummary(party.selection, resolved);
	const leader = isPartyLeader(status);
	const starting = party.busy("queue");
	// Missions the other members suggest, for the leader's button.
	const suggested = leader ? missionSuggestions(members).length : 0;
	// A queue cooldown for leaving or missing matches (conduct.ts). The API
	// refuses a party with any member in one; the merc's own shows here.
	const cooldownUntil = cooldownEnd(status.conduct, now);
	let small = summary.title;
	if (!status.open) {
		small = "The queue opens with the servers";
	} else if (cooldownUntil !== null) {
		small = cooldownButtonLine(cooldownUntil, now);
	} else if (!leader) {
		small = "The party leader starts the queue";
	} else if (starting) {
		small = "Joining the queue";
	}
	const away = members.filter((member) => member.away && !member.you);
	const busyNote = status.open
		? fleetBusyNote(status.lobby, resolved.playlistIds, false)
		: null;

	return (
		<div className="pt-queue pl-go" data-testid="play-action">
			{status.rejoin ? (
				<RejoinCrew now={now} playlists={playlists} rejoin={status.rejoin} />
			) : null}
			<button
				className={`rn-btn rn-btn--xl ${status.open && leader && !status.rejoin && cooldownUntil === null ? "rn-btn--go" : ""}`}
				data-testid="queue-button"
				disabled={
					!(status.open && leader) || starting || cooldownUntil !== null
				}
				onClick={() => void party.queue()}
				type="button"
			>
				Find a game
				<small>{small}</small>
			</button>
			<ConductNote conduct={status.conduct} now={now} />
			{away.length > 0 ? (
				<p>
					{away.map((member) => member.displayName).join(", ")}{" "}
					{away.length === 1 ? "is" : "are"} away
				</p>
			) : null}
			{busyNote ? (
				<p data-testid="fleet-busy" role="note">
					{busyNote}
				</p>
			) : null}
			<PingLimitLine enabled />
			<button
				className="rn-btn rn-btn--sm"
				onClick={onPickMissions ?? scrollToBoard}
				type="button"
			>
				{leader ? "Pick missions" : "Suggest missions"}
				{suggested > 0 ? (
					<span className="pw-count">{suggested} suggested</span>
				) : null}
			</button>
		</div>
	);
}
