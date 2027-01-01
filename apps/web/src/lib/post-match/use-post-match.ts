"use client";

// After a run, as the site talks to the API about it
// (GET and POST /api/renown/post-match, game-data post-match.ts): the
// auto-queue countdown, Queue again and "Continue with this lobby". One
// store for the page, shared by the end screen's block and the portal's
// card (components/portal/post-match-queue.tsx), and one poll feeding it:
// every second while something counts down, slower otherwise
// (post-match-view.ts pollDelay). It keeps asking with the tab in the
// background, slower: TF2 hides the browser, and the API counts a site that
// asked lately as the merc being here. Actions answer the new state at once.
// A run's end is pushed (presence-push.ts): the end screen opens as the
// game server says so, not on the next poll.

import { env } from "@renown/env/web";
import {
	EMPTY_POST_MATCH,
	type PostMatchQueueAgain,
	type PostMatchRematch,
	type PostMatchRequeue,
	type PostMatchState,
	parsePostMatchState,
} from "@renown/game-data";
import { useEffect, useMemo, useSyncExternalStore } from "react";

import { onPostMatchChange } from "@/components/presence-push";
import { noteAutoQueue } from "@/components/use-matchmaking-settings";
import { limited } from "../request-limit";
import { Store } from "../shared-store";
import { steamRequiredOf } from "../steam-required";
import {
	LIVE_POLL_MS,
	movedOn,
	type PostMatchView,
	pollDelay,
	postMatchView,
	readyBySteamId,
	secondsUntil,
} from "./post-match-view";

export type { PostMatchView } from "./post-match-view";

export type PostMatchAction =
	| "toggle"
	| "cancel"
	| "queueAgain"
	| "ready"
	| "leave";

export interface PostMatchHandle {
	/** The API's last answer; null until the first, or signed out. */
	state: PostMatchState | null;
	/** The block's state, for the root's data-state (post-match-view.ts). */
	view: PostMatchView;
	autoQueue: boolean;
	requeue: PostMatchRequeue | null;
	/** Whole seconds left of a pending auto-queue, ticking. */
	countdown: number | null;
	rematch: PostMatchRematch | null;
	/** Whole seconds left of an open lobby's ready timer, ticking. */
	rematchSecondsLeft: number | null;
	/** Ready per merc of the lobby, keyed by Steam ID (debriefLineup's key). */
	readyBySteamId: Readonly<Record<string, boolean>>;
	queueAgain: PostMatchQueueAgain;
	/** The action in flight. */
	busy: PostMatchAction | null;
	/** The last action's refusal, as the API words it, until the next action
	 *  or until the plate goes on (movedOn). */
	error: string | null;
	toggleAutoQueue(on: boolean): Promise<void>;
	cancel(): Promise<void>;
	queueAgainNow(): Promise<void>;
	ready(): Promise<void>;
	leave(): Promise<void>;
}

interface Snapshot {
	busy: PostMatchAction | null;
	error: string | null;
	/** The page's clock, moved on each second while something ticks. */
	now: number;
	/** The API's clock minus the page's, from the last answer. */
	skewMs: number;
	state: PostMatchState | null;
	/** "guest": the API says nobody is signed in; polling stops. */
	status: "off" | "loading" | "ready" | "guest" | "error";
	unlinked: boolean;
}

const INITIAL: Snapshot = {
	busy: null,
	error: null,
	now: 0,
	skewMs: 0,
	state: null,
	status: "off",
	unlinked: false,
};

const UNREACHABLE = "Could not reach Renown. Try again.";
/** After the last user goes, the state is forgotten this much later. */
const FORGET_MS = 5000;

const store = new Store<Snapshot>(INITIAL);
let users = 0;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let tickTimer: ReturnType<typeof setInterval> | null = null;
let forgetTimer: ReturnType<typeof setTimeout> | null = null;
let stopPush: (() => void) | null = null;
let polling = false;

function update(patch: Partial<Snapshot>) {
	store.set({ ...store.get(), ...patch });
}

function endpoint(path: string): URL {
	return new URL(
		`/api/renown/post-match${path}`,
		env.NEXT_PUBLIC_SERVER_URL ?? window.location.origin
	);
}

async function call(
	path: string,
	body?: unknown
): Promise<{ body: unknown; status: number } | null> {
	try {
		const response = await fetch(endpoint(path), {
			cache: "no-store",
			credentials: "include",
			...(body === undefined
				? {}
				: {
						body: JSON.stringify(body),
						headers: { "Content-Type": "application/json" },
						method: "POST",
					}),
			signal: limited(),
		});
		return {
			body: await response.json().catch(() => null),
			status: response.status,
		};
	} catch {
		return null;
	}
}

/** Takes an answer in; answers the refusal's words, or null. */
function apply(
	answer: { body: unknown; status: number } | null
): string | null {
	if (!answer) {
		return UNREACHABLE;
	}
	const { body, status } = answer;
	if (status === 401) {
		update({ state: null, status: "guest", unlinked: false });
		return null;
	}
	if (steamRequiredOf(status, body)) {
		update({ state: null, status: "ready", unlinked: true });
		return null;
	}
	const state = status === 200 ? parsePostMatchState(body) : null;
	if (state) {
		const now = Date.now();
		const { error, state: before } = store.get();
		update({
			error: movedOn(before, state) ? null : error,
			now,
			skewMs: Date.parse(state.generatedAt) - now,
			state,
			status: "ready",
			unlinked: false,
		});
		return null;
	}
	const error =
		typeof body === "object" && body !== null && "error" in body
			? (body as { error: unknown }).error
			: null;
	return typeof error === "string" ? error : UNREACHABLE;
}

function schedule(delay = pollDelay(store.get().state, document.hidden)) {
	if (pollTimer !== null) {
		clearTimeout(pollTimer);
	}
	pollTimer = users > 0 ? setTimeout(() => void poll(), delay) : null;
}

/** Signed out or no Steam: nothing changes until the player does, and a
 *  screen mounted after that asks again. */
function settled(): boolean {
	const { status, unlinked } = store.get();
	return status === "guest" || unlinked;
}

async function poll() {
	pollTimer = null;
	if (users === 0 || polling) {
		return;
	}
	if (store.get().busy === null) {
		polling = true;
		if (store.get().status === "off") {
			update({ status: "loading" });
		}
		const answer = await call("");
		polling = false;
		if (apply(answer) !== null) {
			update({ status: "error" });
		}
	}
	if (!settled()) {
		schedule();
	}
}

function tick() {
	const { state } = store.get();
	const view = postMatchView(state, false);
	if (view === "countdown" || view === "rematch") {
		update({ now: Date.now() });
	}
}

/** Asks now, unless the last answer was one that is told once. */
function askNow() {
	if (!settled()) {
		schedule(0);
	}
}

function onVisible() {
	if (!document.hidden) {
		askNow();
	}
}

function start() {
	if (forgetTimer !== null) {
		clearTimeout(forgetTimer);
		forgetTimer = null;
	}
	if (settled()) {
		update({ status: "off", unlinked: false });
	}
	tickTimer = setInterval(tick, LIVE_POLL_MS);
	document.addEventListener("visibilitychange", onVisible);
	stopPush = onPostMatchChange(askNow);
	schedule(0);
}

function stop() {
	if (pollTimer !== null) {
		clearTimeout(pollTimer);
		pollTimer = null;
	}
	if (tickTimer !== null) {
		clearInterval(tickTimer);
		tickTimer = null;
	}
	document.removeEventListener("visibilitychange", onVisible);
	stopPush?.();
	stopPush = null;
	// Signed out, or the last screen with the block went: the next merc
	// reads their own state.
	forgetTimer = setTimeout(() => {
		forgetTimer = null;
		store.set(INITIAL);
	}, FORGET_MS);
}

async function act(action: PostMatchAction, path: string, body: unknown) {
	if (store.get().busy !== null) {
		return false;
	}
	update({ busy: action, error: null });
	const error = apply(await call(path, body));
	update({ busy: null, error });
	// Without an answer it may have worked all the same: ask at once, and
	// never send it again.
	schedule(error === UNREACHABLE ? 0 : undefined);
	return error === null;
}

const actions = {
	cancel: () => act("cancel", "/cancel", {}).then(() => undefined),
	leave: () => act("leave", "/leave", {}).then(() => undefined),
	queueAgainNow: () =>
		act("queueAgain", "/queue-again", {}).then(() => undefined),
	ready: () => act("ready", "/ready", {}).then(() => undefined),
	toggleAutoQueue: async (on: boolean) => {
		if (await act("toggle", "/auto-queue", { on })) {
			// The settings dialog shows it too; the API saved it already.
			noteAutoQueue(on);
		}
	},
};

/**
 * The player's post-match state, polled while any screen with `enabled`
 * (signed in and online) is mounted.
 */
export function usePostMatch(enabled: boolean): PostMatchHandle {
	useEffect(() => {
		if (!enabled) {
			return;
		}
		users += 1;
		if (users === 1) {
			start();
		}
		return () => {
			users -= 1;
			if (users === 0) {
				stop();
			}
		};
	}, [enabled]);
	const current = useSyncExternalStore(
		store.subscribe,
		store.get,
		() => INITIAL
	);
	const snapshot = enabled ? current : INITIAL;
	return useMemo(() => {
		const { state } = snapshot;
		const rematch = state?.rematch ?? null;
		const requeue = state?.requeue ?? null;
		const serverNow = snapshot.now + snapshot.skewMs;
		return {
			...actions,
			autoQueue: state?.autoQueue ?? false,
			busy: snapshot.busy,
			countdown:
				requeue?.state === "pending"
					? secondsUntil(requeue.dueAt, serverNow)
					: null,
			error: snapshot.error,
			queueAgain: state?.queueAgain ?? EMPTY_POST_MATCH.queueAgain,
			readyBySteamId: readyBySteamId(rematch),
			rematch,
			rematchSecondsLeft:
				rematch?.state === "open"
					? secondsUntil(rematch.endsAt, serverNow)
					: null,
			requeue,
			state,
			view: postMatchView(state, snapshot.unlinked),
		};
	}, [snapshot]);
}
