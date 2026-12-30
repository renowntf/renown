import type { PlaylistId, PostMatchRequeueState } from "@renown/game-data";
import {
	AUTO_QUEUE_COUNTDOWN_SECONDS,
	POST_MATCH_WINDOW_MINUTES,
	REMATCH_READY_SECONDS,
} from "@renown/game-data";

// What the API keeps after a run (game-data post-match.ts): one record per
// merc with their last run and their auto-queue, and one lobby group per run
// for "Continue with this lobby". The rules are pure in post-match-rules.ts
// and post-match-lobby.ts; services/post-match*.ts runs them.

export const POST_MATCH_PLAYERS = "renown_post_match";
export const POST_MATCH_GROUPS = "renown_post_match_groups";

/** The times of post-match, as an object so that tests can change them. */
export const postMatchTuning = {
	/** The auto-queue countdown. */
	countdownMs: AUTO_QUEUE_COUNTDOWN_SECONDS * 1000,
	/**
	 * A merc counts as still on a game server while one synced them this
	 * recently: a server syncs every merc every 2 minutes (sync.inc).
	 */
	gamePresenceMs: 150_000,
	/**
	 * How long the API keeps an auto-queued ticket alive for its player who
	 * is on a game server or has the site open in the background. The same
	 * as a ticket's life in the database (queue-model.ts TICKET_TTL_MS).
	 */
	keepAliveMs: 600_000,
	/**
	 * How long after a countdown held for a merc who stayed with the crew it
	 * starts again if they leave the server: the plugin's crew hold.
	 */
	crewHoldMs: 300_000,
	/** The API looks at such a ticket for its player at most this often. */
	keepAliveEveryMs: 5000,
	/** The ready timer of a lobby group. */
	readyMs: REMATCH_READY_SECONDS * 1000,
	/**
	 * A site that asked about post-match this recently counts as open, if
	 * only in a background tab, which a browser may wake once a minute.
	 */
	sitePresenceMs: 90_000,
	/** How long the state of a run stays (Queue again, the lobby's outcome). */
	windowMs: POST_MATCH_WINDOW_MINUTES * 60_000,
};

/** Why an auto-queue was started. */
export type RequeueCause =
	/** The run ended with the setting on. */
	| "run_end"
	/** The player left the lobby group, or did not ready in time. */
	| "fallback"
	/** The player turned the setting on after the run. */
	| "setting"
	/** The lobby group queued the player (a settled record, no countdown). */
	| "lobby";

export interface StoredRequeue {
	cause: RequeueCause;
	/** When the countdown ends and the API queues. */
	dueAt: Date;
	/**
	 * True when the merc was still on the run's server when it ran out, or
	 * when the lobby they readied up in closed: they go on with the crew. If they leave the server while its crew hold
	 * lasts, the countdown starts again.
	 */
	heldByCrew?: boolean;
	/**
	 * True when a ready-up in the lobby group stopped it: leaving the group,
	 * or a group that does not take the player, starts it again.
	 */
	heldByReady: boolean;
	message: string | null;
	/** The party the countdown is for; null for a player on their own. */
	partyId: string | null;
	playlistId: PlaylistId;
	/** When it was queued, cancelled or failed. */
	settledAt: Date | null;
	state: PostMatchRequeueState;
}

/** One merc after their last run. */
export interface StoredPostMatch {
	/** The Steam ID. */
	_id: string;
	endedAt: Date;
	/** MongoDB removes the record after this time. */
	expiresAt: Date;
	/** The lobby group of the run, when the playlist has one. */
	groupId: string | null;
	playlistId: PlaylistId;
	/** The auto-queue this merc owns: their own, or their party's as leader. */
	requeue: StoredRequeue | null;
	runId: string;
	serverId: string;
	updatedAt: Date;
}

export interface StoredGroupMember {
	displayName: string;
	image: string | null;
	joinedAt: Date;
	/** Led the party they played the run in. */
	leader: boolean;
	leftAt: Date | null;
	readyAt: Date | null;
	steamId: string;
}

/** What came of a lobby group once it closed. */
export interface StoredGroupOutcome {
	/**
	 * Mercs who readied and stay in a party with someone outside the group.
	 * Missing on a group closed before this was kept.
	 */
	elsewhere?: string[];
	/** A refusal of the queue for the party or a merc, by Steam ID. */
	failures: Record<string, string>;
	/** Ready mercs left out: they already had a match on their ticket. */
	inMatch: string[];
	/**
	 * The mercs put in one party. They were queued together, unless one of
	 * them was still on the run's server (also in `stayed`).
	 */
	party: string[];
	/** The leader of `party`. */
	partyLeader: string | null;
	/** Ready mercs queued on their own: one alone, or past the party's size. */
	solo: string[];
	/**
	 * Mercs still on the run's server when it closed: they go on with the
	 * crew there. Missing on a group closed before this was kept.
	 */
	stayed?: string[];
}

/** "Continue with this lobby" for one run: everyone who played it. */
export interface StoredGroup {
	/** `serverId:runId`. */
	_id: string;
	closedAt: Date | null;
	endsAt: Date;
	expiresAt: Date;
	/** The Steam IDs of `members`, so a merc finds their group. */
	memberIds: string[];
	members: StoredGroupMember[];
	openedAt: Date;
	outcome: StoredGroupOutcome | null;
	playlistId: PlaylistId;
	runId: string;
	serverId: string;
	state: "open" | "formed" | "closed";
}

/** The key of a run's lobby group. */
export function groupKey(serverId: string, runId: string): string {
	return `${serverId}:${runId}`;
}
