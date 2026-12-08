// After a run: auto-queue for the next match and "Continue with this lobby".
// The API keeps the state per player (apps/server post-match-*.ts and
// routes/post-match.ts); the site reads it with apps/web
// lib/post-match/use-post-match.ts and shows it on the end screen and as a
// card on every screen (components/portal/post-match-queue.tsx). The rules
// are in the docs, lobby-and-queue.mdx "After a run".

import type { PlaylistId } from "./playlist-ids";

/** How long the auto-queue countdown runs before the API queues, in seconds. */
export const AUTO_QUEUE_COUNTDOWN_SECONDS = 10;
/** How long "Continue with this lobby" waits for everyone to ready, in seconds. */
export const REMATCH_READY_SECONDS = 60;
/**
 * How long after a run its post-match state stays: Queue again on the end
 * screen and the outcome of the lobby, in minutes.
 */
export const POST_MATCH_WINDOW_MINUTES = 15;

/**
 * Where an auto-queue stands:
 * - `pending`: the countdown runs; the API queues at `dueAt`.
 * - `queued`: the API put the player (or their party) in the queue.
 * - `cancelled`: the player cancelled, readied up with the lobby or turned
 *   auto-queue off; `message` says which.
 * - `failed`: the queue refused (a cooldown, the servers closed, a member
 *   away); `message` is the queue's own reason.
 */
export const POST_MATCH_REQUEUE_STATES = [
	"pending",
	"queued",
	"cancelled",
	"failed",
] as const;
export type PostMatchRequeueState = (typeof POST_MATCH_REQUEUE_STATES)[number];

/** The auto-queue of a player, or of the party they are in. */
export interface PostMatchRequeue {
	/** True when this player may cancel it: their own, or they lead the party. */
	canCancel: boolean;
	/** When the countdown ends (ISO 8601, UTC). */
	dueAt: string;
	/** Why it was cancelled or failed, one line; null otherwise. */
	message: string | null;
	/**
	 * Set when the countdown is the party's: its leader's setting counts and
	 * the leader queues everyone. Null for a player on their own.
	 */
	party: {
		leaderName: string;
		/** Members in the party now, the leader too. */
		size: number;
		youLead: boolean;
	} | null;
	playlistId: PlaylistId;
	state: PostMatchRequeueState;
}

/** One merc of a "Continue with this lobby" group. */
export interface PostMatchRematchMember {
	displayName: string;
	image: string | null;
	/** Led the party they played the run in. */
	leader: boolean;
	left: boolean;
	/** Ready by hand, or still on the run's server with the crew (`stayed`). */
	ready: boolean;
	/**
	 * Still on the run's server: the crew hold keeps them together there, so
	 * they go on with the crew and count as ready.
	 */
	stayed: boolean;
	/** The Steam ID: the key of the merc in the end screen's squad lineup. */
	steamId: string;
	you: boolean;
}

/**
 * Where a lobby group stands:
 * - `open`: the ready timer runs.
 * - `formed`: the ready mercs were put together and queued.
 * - `closed`: nobody (or only mercs already in a match) readied up.
 */
export const POST_MATCH_REMATCH_STATES = ["open", "formed", "closed"] as const;
export type PostMatchRematchState = (typeof POST_MATCH_REMATCH_STATES)[number];

/** "Continue with this lobby": everyone who played the run, for 60 seconds. */
export interface PostMatchRematch {
	/** When the ready timer runs out (ISO 8601, UTC). */
	endsAt: string;
	id: string;
	/** In the order they finished the run, the reader too. */
	members: PostMatchRematchMember[];
	/** What came of it for this player, one line; null while open. */
	outcome: string | null;
	playlistId: PlaylistId;
	/** "Ready x/y": x mercs ready of y who did not leave. */
	ready: number;
	state: PostMatchRematchState;
	total: number;
}

/** Queue again: one click for the playlist of the run that ended. */
export interface PostMatchQueueAgain {
	available: boolean;
	playlistId: PlaylistId | null;
	/** Why it is not offered, when the player could expect it; null otherwise. */
	reason: string | null;
}

/**
 * The answer of GET /api/renown/post-match and of every post-match action
 * (POST /api/renown/post-match/{auto-queue,cancel,queue-again,ready,leave}).
 */
export interface PostMatchState {
	/** The player's own auto-queue setting (matchmaking settings). */
	autoQueue: boolean;
	generatedAt: string;
	/** True while the player holds a queue ticket. */
	queued: boolean;
	queueAgain: PostMatchQueueAgain;
	rematch: PostMatchRematch | null;
	requeue: PostMatchRequeue | null;
	/**
	 * False while the servers are closed to this player (play gate): nothing
	 * queues, and Queue again says "Servers are closed right now".
	 */
	serversOpen: boolean;
	/** The player's last run, while its post-match window lasts. */
	run: {
		endedAt: string;
		playlistId: PlaylistId;
		runId: string;
	} | null;
}

/** The state of a player with no run lately and no setting on. */
export const EMPTY_POST_MATCH: PostMatchState = {
	autoQueue: false,
	generatedAt: new Date(0).toISOString(),
	queueAgain: { available: false, playlistId: null, reason: null },
	queued: false,
	rematch: null,
	requeue: null,
	run: null,
	serversOpen: true,
};

/** "Ready 2/4" */
export function rematchReadyLabel(
	rematch: Pick<PostMatchRematch, "ready" | "total">
): string {
	return `Ready ${rematch.ready}/${rematch.total}`;
}
