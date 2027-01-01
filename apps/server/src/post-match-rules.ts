import type {
	PlaylistId,
	PostMatchQueueAgain,
	PostMatchRequeue,
	PostMatchState,
} from "@renown/game-data";
import { SERVERS_CLOSED } from "@renown/game-data";

import { publicGroup } from "./post-match-lobby";
import {
	postMatchTuning,
	type RequeueCause,
	type StoredGroup,
	type StoredPostMatch,
	type StoredRequeue,
} from "./post-match-model";

// The auto-queue as pure rules: a countdown that starts, is cancelled, held
// by a ready-up, started again, and settles. And the answer a merc reads.
// Nothing here reads the database or the clock.

/** A countdown that starts now. */
export function startCountdown(
	now: number,
	playlistId: PlaylistId,
	partyId: string | null,
	cause: RequeueCause
): StoredRequeue {
	return {
		cause,
		dueAt: new Date(now + postMatchTuning.countdownMs),
		heldByReady: false,
		message: null,
		partyId,
		playlistId,
		settledAt: null,
		state: "pending",
	};
}

/** The countdown stopped: `heldByReady` when a ready-up stopped it. */
export function stopCountdown(
	requeue: StoredRequeue,
	now: number,
	message: string,
	heldByReady = false
): StoredRequeue {
	if (requeue.state !== "pending") {
		return requeue;
	}
	return {
		...requeue,
		heldByReady,
		message,
		settledAt: new Date(now),
		state: "cancelled",
	};
}

/** The countdown ran out and the API asked the queue: `failure` is its refusal. */
export function settleCountdown(
	requeue: StoredRequeue,
	now: number,
	failure: string | null
): StoredRequeue {
	return {
		...requeue,
		heldByReady: false,
		message: failure,
		settledAt: new Date(now),
		state: failure ? "failed" : "queued",
	};
}

/** True when the countdown is due now. */
export function countdownDue(
	requeue: StoredRequeue | null,
	now: number
): boolean {
	return requeue?.state === "pending" && requeue.dueAt.getTime() <= now;
}

/**
 * Whether a merc's auto-queue starts again: when they leave the lobby group
 * or it goes on without them. Only with the setting on, without a ticket,
 * and never over a countdown they cancelled themselves or one still running.
 */
export function fallsBack(
	requeue: StoredRequeue | null,
	autoQueue: boolean,
	hasTicket: boolean
): boolean {
	if (!autoQueue || hasTicket) {
		return false;
	}
	if (!requeue) {
		return true;
	}
	if (requeue.state === "pending") {
		return false;
	}
	if (requeue.state === "cancelled") {
		return requeue.heldByReady;
	}
	// Queued before and the ticket is gone since (the old party broke up),
	// or the queue refused: the merc goes the normal way again.
	return true;
}

/** Who the auto-queue is for, as the reader's party stands now. */
export interface PartyView {
	leaderId: string;
	leaderName: string;
	partyId: string;
	size: number;
}

/**
 * The auto-queue a merc reads: their own, or, in a party of two or more,
 * the leader's for this party (only the leader's setting counts).
 */
export function publicRequeue(
	viewer: string,
	own: StoredPostMatch | null,
	party: PartyView | null,
	leaderRecord: StoredPostMatch | null
): PostMatchRequeue | null {
	const youLead = !party || party.leaderId === viewer;
	const record = youLead ? own : leaderRecord;
	const requeue = record?.requeue ?? null;
	if (!requeue) {
		return null;
	}
	// The countdown queues the owner's party as it is when it runs out. A
	// member reads the leader's only when it is about them: started for this
	// party, or after the run they played together (each merc of a Raid has a
	// run id of their own, and one lobby with the squad).
	if (
		!youLead &&
		requeue.partyId !== party?.partyId &&
		record?.runId !== own?.runId &&
		!(own?.groupId && record?.groupId === own.groupId)
	) {
		return null;
	}
	return toPublic(
		requeue,
		youLead,
		party ? { leaderName: party.leaderName, size: party.size, youLead } : null
	);
}

function toPublic(
	requeue: StoredRequeue,
	canCancel: boolean,
	party: PostMatchRequeue["party"]
): PostMatchRequeue {
	return {
		canCancel: canCancel && requeue.state === "pending",
		dueAt: requeue.dueAt.toISOString(),
		message: requeue.message,
		party,
		playlistId: requeue.playlistId,
		state: requeue.state,
	};
}

/** Whether Queue again is offered, and why not when the merc could expect it. */
export function queueAgainOf(
	own: StoredPostMatch | null,
	party: PartyView | null,
	viewer: string,
	hasTicket: boolean,
	requeue: PostMatchRequeue | null,
	serversOpen = true
): PostMatchQueueAgain {
	const playlistId = own?.playlistId ?? null;
	if (!playlistId) {
		return { available: false, playlistId: null, reason: null };
	}
	if (hasTicket) {
		return { available: false, playlistId, reason: "You are in the queue" };
	}
	if (!serversOpen) {
		return { available: false, playlistId, reason: SERVERS_CLOSED };
	}
	if (requeue?.state === "pending") {
		return {
			available: false,
			playlistId,
			reason: "The countdown queues you",
		};
	}
	if (party && party.leaderId !== viewer) {
		return {
			available: false,
			playlistId,
			reason: `${party.leaderName} leads the party and queues it`,
		};
	}
	return { available: true, playlistId, reason: null };
}

/** The line while the merc is ready in an open lobby: it queues them. */
export const READY_IN_LOBBY = "You readied up with the lobby";

/** The refusal of Queue again when the merc has no run to queue again for. */
export const NO_RUN = "No run to queue again for";

/**
 * Why Queue again is refused before the queue is asked: no run in the last
 * 15 minutes, or the merc is ready in the open lobby. Null when it may go on.
 */
export function queueAgainRefusal(
	own: StoredPostMatch | null,
	group: StoredGroup | null,
	steamId: string,
	now: number
): string | null {
	if (!own || now - own.endedAt.getTime() >= postMatchTuning.windowMs) {
		return NO_RUN;
	}
	return readyInOpenGroup(group, steamId) ? READY_IN_LOBBY : null;
}

/** Whether the merc is ready in this group while it is open. */
export function readyInOpenGroup(
	group: StoredGroup | null,
	steamId: string
): boolean {
	return (
		group?.state === "open" &&
		group.members.some(
			(member) => member.steamId === steamId && member.readyAt && !member.leftAt
		)
	);
}

/** Everything a merc reads after a run. */
export interface StateParts {
	autoQueue: boolean;
	group: StoredGroup | null;
	hasTicket: boolean;
	leaderRecord: StoredPostMatch | null;
	now: number;
	own: StoredPostMatch | null;
	party: PartyView | null;
	/** The play gate lets this merc queue (ActingPlayer.mayQueue). */
	serversOpen: boolean;
	/** Mercs of the open group still on the run's server (stayingOn). */
	staying: ReadonlySet<string>;
	viewer: string;
}

/** The answer of every post-match endpoint. */
export function postMatchState(parts: StateParts): PostMatchState {
	const { group, hasTicket, now, own, viewer } = parts;
	const requeue = publicRequeue(viewer, own, parts.party, parts.leaderRecord);
	// A group shows once two mercs are in it; one alone has no lobby.
	const rematch =
		group && group.members.length > 1
			? publicGroup(group, viewer, parts.staying)
			: null;
	const again = queueAgainOf(
		own,
		parts.party,
		viewer,
		hasTicket,
		requeue,
		parts.serversOpen
	);
	// Ready in the lobby: the lobby queues the merc when it closes.
	const queueAgain =
		again.available && readyInOpenGroup(group, viewer)
			? { ...again, available: false, reason: READY_IN_LOBBY }
			: again;
	return {
		autoQueue: parts.autoQueue,
		generatedAt: new Date(now).toISOString(),
		queueAgain,
		queued: hasTicket,
		rematch,
		requeue,
		run: own
			? {
					endedAt: own.endedAt.toISOString(),
					playlistId: own.playlistId,
					runId: own.runId,
				}
			: null,
		serversOpen: parts.serversOpen,
	};
}
