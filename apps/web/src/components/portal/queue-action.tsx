"use client";

// What stands where the Play button was, for a merc signed in with Steam once
// the servers are open: "Find a game" queues the whole party for the missions
// it picked. Then the queue reads like TF2's own matchmaking panel: the
// spinner while it searches, and at the end "Your match is ready" with
// Join Now, which opens TF2 on the server holding the party's slots.

import type {
	PartyRejoin,
	PartyStatus,
	PlaylistState,
} from "@renown/game-data";
import {
	missionSuggestions,
	resolveSelection,
	unfitPicks,
} from "@renown/game-data";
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
	queueAnnouncement,
	queueStageLines,
	queueSummary,
} from "../party-view";
import { siteTime } from "../site-clock";
import type { PartyState } from "../use-party";
import { AotTags } from "./aot-tags";
import { leadsParty, memberReady, waitingLine } from "./party-ready";
import { PingLimitLine } from "./ping-limit-line";
import {
	ConductNote,
	cooldownButtonLine,
	cooldownEnd,
	DeclineWarning,
} from "./queue-conduct";
import { QueuedWithoutYou, ReadyButton } from "./ready-action";
import { ServerPing } from "./region-ping";

import "../../styles/party.css";
import "../../styles/party-wants.css";

/** A zero-width space: an invisible place a long word may wrap. */
const WRAP_HERE = String.fromCodePoint(0x20_0b);

/** The panel's classes: its stage, and "is-joining" while TF2 opens. */
function stageClass(stage: string, joining: boolean): string {
	return joining ? `pt-stage is-${stage} is-joining` : `pt-stage is-${stage}`;
}

/** The way out of the queue. A member leaves it alone; the party's leader
 *  stops it for everyone, so their button says so. */
function leaveLabel(match: boolean, leads: boolean, leaving: boolean): string {
	if (leaving) {
		return leads ? "Stopping" : "Leaving";
	}
	if (match) {
		return leads ? "Abandon for all" : "Abandon";
	}
	return leads ? "Stop queue" : "Leave queue";
}

/** TF2's buttons at the foot of the panel: Join Now and Abandon once a
 *  match is ready, Leave queue (or the leader's Stop queue) before. */
function QueueButtons({
	address,
	joining,
	leads,
	leaving,
	onJoin,
	onLeave,
}: {
	address: string | null;
	joining: boolean;
	/** True for the leader of a party, who stops it for everyone. */
	leads: boolean;
	leaving: boolean;
	onJoin: (connectAddress: string) => void;
	onLeave: () => Promise<unknown>;
}) {
	return (
		<div className="pt-acts">
			{address ? (
				<button
					className="pt-btn pt-btn--go"
					data-testid="play-button"
					onClick={() => onJoin(address)}
					type="button"
				>
					{joining ? "Join again" : "Join Now"}
				</button>
			) : null}
			<button
				className="pt-btn"
				data-testid="queue-leave"
				disabled={leaving}
				onClick={() => void onLeave()}
				type="button"
			>
				{leaveLabel(address !== null, leads, leaving)}
			</button>
		</div>
	);
}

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
	const address = queue.stage === "ready" ? queue.match?.connectAddress : null;
	const joining = Boolean(address) && launched === address;
	const busyNote =
		queue.stage === "searching"
			? fleetBusyNote(status.lobby, entriesPlaylistIds(queue.entryIds), true)
			: null;

	function launch(connectAddress: string) {
		setLaunched(connectAddress);
		launchGame({
			connectAddress,
			entryTitle: title,
			mapId: entry?.mapId,
		});
	}

	// TF2's matchmaking panel: a dark plate with the TF2 spinner while the
	// queue works, "Your match is ready" with Join Now and Abandon at the end.
	return (
		<div className="pt-queue pl-go" data-testid="play-action">
			<div className={stageClass(queue.stage, joining)}>
				<p
					aria-atomic="true"
					aria-live="polite"
					className="sr-only"
					role="status"
				>
					{queueAnnouncement(queue, title)}
				</p>
				{/* A name like Ctrl+Alt+Destruction may wrap after each "+". */}
				<b aria-hidden="true">
					{joining ? "Joining" : lines.title}
					{lines.clock ? <time className="pt-clock">{lines.clock}</time> : null}
				</b>
				{lines.detail ? (
					<span aria-hidden="true">
						{lines.detail.replaceAll("+", `+${WRAP_HERE}`)}
					</span>
				) : null}
				{title && lines.detail === title ? (
					<AotTags side={entry?.aotSide} size="sm" />
				) : null}
				{lines.held ? <em aria-hidden="true">{lines.held}</em> : null}
				{queue.match ? (
					<ServerPing
						location={queue.match.location}
						pingUrl={queue.match.pingUrl}
					/>
				) : null}
				<QueueButtons
					address={address ?? null}
					joining={joining}
					leads={leadsParty(status)}
					leaving={party.busy("queue-leave")}
					onJoin={launch}
					onLeave={party.cancelQueue}
				/>
			</div>

			{joining ? (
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
			{queue.stage === "ready" ? (
				<DeclineWarning conduct={status.conduct} />
			) : null}
		</div>
	);
}

/**
 * The way back to the team the merc plays with. A merc who drops out of a run
 * (a crash, a lost connection) keeps their seat for 3 minutes, and when a run
 * ends the server holds a slot for each of its mercs for a few minutes; a merc
 * who dropped out (a crash, the map change, a look at the website) sees it here,
 * as TF2's own "Game In Progress" panel with its Rejoin button.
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
	const entry = findPickEntry(pickGroups(playlists), rejoin.entryId);
	const title = entry?.title ?? null;

	function launch() {
		setLaunched(true);
		launchGame({
			connectAddress: rejoin.connectAddress,
			entryTitle: title,
			verb: "rejoin",
		});
	}

	return (
		<>
			<div className={`${stageClass("ready", launched)} pt-rejoin`}>
				<p className="sr-only" role="status">
					Your team is still in a game. Your slot is held.
				</p>
				<b aria-hidden="true">{launched ? "Joining" : "Game in progress"}</b>
				<span aria-hidden="true">
					{title ? title.replaceAll("+", `+${WRAP_HERE}`) : "Your game"}
				</span>
				<AotTags side={entry?.aotSide} size="sm" />
				<em aria-hidden="true">{`Your slot is held for ${formatWait(left)}`}</em>
				<ServerPing location={rejoin.location} pingUrl={rejoin.pingUrl} />
				<div className="pt-acts">
					<button
						className="pt-btn pt-btn--go"
						data-testid="rejoin-button"
						onClick={launch}
						type="button"
					>
						{launched ? "Rejoin again" : "Rejoin"}
					</button>
				</div>
			</div>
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
	now: deviceNow,
	onPickMissions,
	party,
	playlists,
}: {
	/** The page's clock; every time in the party's answer is the API's. */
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
	const now = siteTime(deviceNow);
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
	// A picked mission the party outgrew: the API refuses the queue, so the
	// button says which one instead (party-size.ts of game-data).
	const [unfit] = unfitPicks(playlists, party.selection, members.length);
	const fitsNone = available.length === 0 && playlists.length > 0;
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
	// Why the merc cannot queue at all, leader or not.
	let shut: string | null = null;
	if (!status.open) {
		shut = "The queue opens with the servers";
	} else if (cooldownUntil !== null) {
		shut = cooldownButtonLine(cooldownUntil, now);
	}
	// Who still has to ready up; the API refuses the queue until then.
	const waiting = waitingLine(members);
	// Nobody queues in the middle of a wave. The API says who is in one, and
	// tells this page when it ends. Ready up and Rejoin stay on.
	const waveBlock = status.waveBlock ?? null;
	let small = summary.title;
	if (shut) {
		small = shut;
	} else if (waveBlock) {
		small = waveBlock;
	} else if (unfit) {
		small = `${unfit.title}: ${unfit.reason}`;
	} else if (fitsNone) {
		small = `No mission takes ${members.length} mercs`;
	} else if (waiting) {
		small = waiting;
	} else if (starting) {
		small = "Joining the queue";
	}
	const blocked =
		shut !== null ||
		waveBlock !== null ||
		Boolean(unfit) ||
		fitsNone ||
		waiting !== null;
	const me = members.find((member) => member.you);
	const away = members.filter((member) => member.away && !member.you);
	const busyNote = status.open
		? fleetBusyNote(status.lobby, resolved.playlistIds, false)
		: null;

	return (
		<div className="pt-queue pl-go" data-testid="play-action">
			{status.rejoin ? (
				<RejoinCrew now={now} playlists={playlists} rejoin={status.rejoin} />
			) : null}
			{leader ? (
				<button
					className={`rn-btn rn-btn--xl ${status.rejoin || blocked ? "" : "rn-btn--go"}`}
					data-testid="queue-button"
					disabled={starting || blocked}
					onClick={() => void party.queue()}
					type="button"
				>
					Find a game
					<small>{small}</small>
				</button>
			) : (
				<ReadyButton
					blocked={shut}
					party={party}
					ready={me ? memberReady(me) : false}
				/>
			)}
			<QueuedWithoutYou party={party} status={status} />
			<ConductNote conduct={status.conduct} now={now} />
			{unfit && leader ? (
				<p role="note">Untick it in Pick missions, or pick a bigger mission.</p>
			) : null}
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
