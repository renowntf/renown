// What the post-match block and card show, from the API's answer
// (game-data post-match.ts): one view name for the markup's data-state, the
// seconds left, who is ready keyed as the end screen's lineup keys its
// mercs, and how often to ask again. Pure, so it is tested on its own
// (post-match-view.test.ts); use-post-match.ts holds the store.

import type { PostMatchRematch, PostMatchState } from "@renown/game-data";

/**
 * The block's state, the root's `data-state`:
 * - `unlinked`: no Steam account linked (the API answered STEAM_REQUIRED)
 * - `closed`: the servers are closed to this player
 * - `rematch`: the ready check "Play again together?" is open for this
 *   player (ready x/y, the timer)
 * - `countdown`: the auto-queue counts down (yours, or your party leader's)
 * - `split`: the ready check ended; its outcome line says how it went
 * - `queued`: in the queue
 * - `again`: Queue again is offered (one click)
 * - `off`: nothing to do or show after a run
 */
export type PostMatchView =
	| "off"
	| "countdown"
	| "queued"
	| "again"
	| "rematch"
	| "split"
	| "closed"
	| "unlinked";

export function postMatchView(
	state: PostMatchState | null,
	unlinked: boolean
): PostMatchView {
	if (unlinked) {
		return "unlinked";
	}
	if (!state) {
		return "off";
	}
	if (!state.serversOpen && state.run) {
		return "closed";
	}
	// A merc who skipped the ready check is done with it, though it still
	// runs for the others: their plate goes back to their own next match (the
	// countdown, the queue, Queue again), never a lobby with nothing to press.
	const open = state.rematch?.state === "open";
	const skipped =
		open && state.rematch?.members.some((member) => member.you && member.left);
	if (open && !skipped) {
		return "rematch";
	}
	if (state.requeue?.state === "pending") {
		return "countdown";
	}
	if (state.rematch && !open) {
		return "split";
	}
	if (state.queued) {
		return "queued";
	}
	return state.queueAgain.available ? "again" : "off";
}

/**
 * Whether the plate went on to another state or another run: a refusal of a
 * press made before that is no longer true.
 */
export function movedOn(
	before: PostMatchState | null,
	after: PostMatchState
): boolean {
	return (
		before?.run?.runId !== after.run?.runId ||
		postMatchView(before, false) !== postMatchView(after, false)
	);
}

/** The API's lines about the ready check call the run's squad "the lobby",
 * which on this site is the party room: the plate says them in the words of
 * its own buttons. A line not listed here shows as the API wrote it. */
const PLAIN_LINES: readonly (readonly [RegExp, string])[] = [
	[/^Lobby queued, (\d+) mercs$/, "Queued together, $1 mercs"],
	[
		/^The lobby was full, you are queued on your own$/,
		"The party was full, so you are queued on your own",
	],
	[/^The lobby went on without you$/, "The others queued without you"],
	[/^You left the lobby$/, "You skipped the ready check"],
	[/^You readied up with the lobby$/, "You readied up with the squad"],
];

export function plainLine(line: string | null | undefined): string | null {
	if (!line) {
		return null;
	}
	for (const [pattern, plain] of PLAIN_LINES) {
		if (pattern.test(line)) {
			return line.replace(pattern, plain);
		}
	}
	return line;
}

/** Whole seconds until `iso`, never below 0; null without a time. */
export function secondsUntil(iso: string | null | undefined, now: number) {
	const end = iso ? Date.parse(iso) : Number.NaN;
	return Number.isFinite(end)
		? Math.max(0, Math.ceil((end - now) / 1000))
		: null;
}

/**
 * Ready per merc of the lobby, keyed by Steam ID: the key debriefLineup()
 * gives each merc (merc.playerId), so the stage plates can show the tick.
 */
export function readyBySteamId(
	rematch: PostMatchRematch | null
): Readonly<Record<string, boolean>> {
	const ready: Record<string, boolean> = {};
	for (const member of rematch?.members ?? []) {
		ready[member.steamId] = member.ready && !member.left;
	}
	return ready;
}

/** Asked every second while a countdown or a lobby timer runs. */
export const LIVE_POLL_MS = 1000;
/** While a run's post-match window lasts, or the setting is on. */
export const WINDOW_POLL_MS = 4000;
/** Nothing after a run: waiting for the next run to end. */
export const IDLE_POLL_MS = 10_000;
/** The same, with the tab in the background. It keeps asking, slower: the
 * API counts a site that asked lately as the merc being here. */
export const HIDDEN_POLL_MS = 30_000;

/** How long until the hook asks the API again. */
export function pollDelay(
	state: PostMatchState | null,
	hidden: boolean
): number {
	const view = postMatchView(state, false);
	if (view === "countdown" || view === "rematch") {
		return LIVE_POLL_MS;
	}
	// With auto-queue on, the next run's 10 s countdown must show while it
	// runs, so the site asks as often as in a run's window.
	const active =
		Boolean(state?.run) || state?.queued === true || state?.autoQueue === true;
	if (hidden) {
		return active ? WINDOW_POLL_MS * 2 : HIDDEN_POLL_MS;
	}
	return active ? WINDOW_POLL_MS : IDLE_POLL_MS;
}

/**
 * Whether the card shows on the portal's screens: while something counts
 * down or waits on the player, never for a queue (the lobby shows that) or
 * a missing Steam link, and not once closed for this run.
 */
export function cardShows(
	view: PostMatchView,
	state: PostMatchState | null,
	closedRunId: string | null
): boolean {
	if (view === "off" || view === "unlinked" || view === "queued") {
		return false;
	}
	if (view === "countdown" || view === "rematch") {
		return true;
	}
	return Boolean(state?.run) && state?.run?.runId !== closedRunId;
}
