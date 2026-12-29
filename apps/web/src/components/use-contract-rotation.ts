"use client";

// Daily orders and weekly operations (contract-rotation.ts) as the API
// posts them:
//   GET  /api/renown/contracts/rotation   today's orders and this week's
//                                         operations, with the merc's progress
//                                         when signed in
//   POST /api/renown/contracts/reroll     swaps one open daily order
//   POST /api/renown/contracts/track      pins one in the game's side panel
// The tab badge and the Contracts board read the same answer: one store,
// one request. It asks again every minute while the page is in view (progress
// comes from the game), and right after a reset. A malformed answer never
// reaches the screen. An API from before the rotation answers 404: the board
// then says the orders are not posted yet.

import { env } from "@renown/env/web";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import {
	type ContractRotation,
	parseRerollAnswer,
	parseRotation,
	parseTrackAnswer,
	type RotationContract,
	withReroll,
	withTracked,
} from "./contract-rotation";

export type RotationStatus =
	| "loading"
	| "ready"
	| "missing"
	| "error"
	| "offline";

interface RotationState {
	/** Whose answer this is: signed in or not. Null before the first ask. */
	authenticated: boolean | null;
	fetchedAt: number;
	rerolling: string | null;
	rotation: ContractRotation | null;
	status: RotationStatus;
	/** The contract whose Track button was pressed, until the API answers. */
	tracking: string | null;
}

export type TrackResult = { ok: true } | { ok: false; reason: string };

export type RerollResult =
	| { contract: RotationContract; ok: true }
	| { ok: false; reason: string };

const ROTATION_PATH = "/api/renown/contracts/rotation";
const REROLL_PATH = "/api/renown/contracts/reroll";
const TRACK_PATH = "/api/renown/contracts/track";
const POLL_MS = 60_000;
/** Two screens asking at once share one request. */
const FRESH_MS = 20_000;
/** setTimeout cannot wait longer than this. */
const MAX_TIMEOUT = 2_147_000_000;

const EMPTY: RotationState = {
	authenticated: null,
	fetchedAt: 0,
	rerolling: null,
	rotation: null,
	status: "loading",
	tracking: null,
};

let state: RotationState = EMPTY;
let inFlight: { authenticated: boolean; promise: Promise<void> } | null = null;
const listeners = new Set<() => void>();
/** Changes the merc made here. An answer asked for before one is old. */
let changes = 0;

function setState(patch: Partial<RotationState>) {
	state = { ...state, ...patch };
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

const read = () => state;
const readServer = () => EMPTY;

function load(authenticated: boolean, force = false): Promise<void> {
	if (inFlight && inFlight.authenticated === authenticated) {
		return inFlight.promise;
	}
	const same = state.authenticated === authenticated;
	if (
		!force &&
		same &&
		state.status === "ready" &&
		Date.now() - state.fetchedAt < FRESH_MS
	) {
		return Promise.resolve();
	}
	if (!same) {
		// Signed in or out since: the old answer is someone else's.
		setState({ ...EMPTY, authenticated });
	}
	const before = changes;
	const promise = fetch(new URL(ROTATION_PATH, env.NEXT_PUBLIC_SERVER_URL), {
		cache: "no-store",
		credentials: "include",
	})
		.then(async (response) => {
			if (state.authenticated !== authenticated || changes !== before) {
				return;
			}
			if (response.status === 404) {
				setState({ fetchedAt: Date.now(), rotation: null, status: "missing" });
				return;
			}
			const answer: unknown = await response.json().catch(() => null);
			const rotation = response.ok ? parseRotation(answer) : null;
			if (rotation) {
				setState({ fetchedAt: Date.now(), rotation, status: "ready" });
			} else if (state.status !== "ready") {
				// A bad answer after a good one keeps the good one on screen.
				setState({ fetchedAt: Date.now(), status: "error" });
			}
		})
		.catch((error: unknown) => {
			if (state.authenticated === authenticated && state.status !== "ready") {
				setState({
					fetchedAt: Date.now(),
					status: error instanceof TypeError ? "offline" : "error",
				});
			}
		})
		.finally(() => {
			if (inFlight?.promise === promise) {
				inFlight = null;
			}
		});
	inFlight = { authenticated, promise };
	return promise;
}

async function errorReason(
	response: Response,
	words: { conflict: string; failed: string; signIn: string }
): Promise<string> {
	if (response.status === 401) {
		return words.signIn;
	}
	const answer = (await response.json().catch(() => null)) as {
		error?: unknown;
		message?: unknown;
	} | null;
	const said = answer?.message ?? answer?.error;
	if (typeof said === "string" && said.trim() && said.length < 160) {
		return said.trim();
	}
	return response.status === 409 ? words.conflict : words.failed;
}

const REROLL_WORDS = {
	conflict: "That order cannot be rerolled now.",
	failed: "Could not reroll. Try again in a minute.",
	signIn: "Sign in again to reroll.",
};
const TRACK_WORDS = {
	conflict: "That contract cannot be tracked now.",
	failed: "Could not save that. Try again in a minute.",
	signIn: "Sign in again to track contracts.",
};

async function rerollOrder(
	authenticated: boolean,
	contractId: string
): Promise<RerollResult> {
	if (!authenticated) {
		return { ok: false, reason: "Sign in to reroll." };
	}
	if (state.rerolling) {
		return { ok: false, reason: "One reroll at a time." };
	}
	setState({ rerolling: contractId });
	try {
		const response = await fetch(
			new URL(REROLL_PATH, env.NEXT_PUBLIC_SERVER_URL),
			{
				body: JSON.stringify({ contractId }),
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				method: "POST",
			}
		);
		if (!response.ok) {
			return { ok: false, reason: await errorReason(response, REROLL_WORDS) };
		}
		const answer = parseRerollAnswer(await response.json().catch(() => null));
		if (!answer) {
			return { ok: false, reason: "Could not read the new order." };
		}
		changes += 1;
		if (state.rotation) {
			setState({ rotation: withReroll(state.rotation, contractId, answer) });
		}
		return { contract: answer.contract, ok: true };
	} catch {
		return { ok: false, reason: "No connection. Try again in a minute." };
	} finally {
		setState({ rerolling: null });
	}
}

async function trackOne(
	contractId: string,
	tracked: boolean
): Promise<TrackResult> {
	if (state.tracking) {
		return { ok: false, reason: "One at a time." };
	}
	setState({ tracking: contractId });
	try {
		const response = await fetch(
			new URL(TRACK_PATH, env.NEXT_PUBLIC_SERVER_URL),
			{
				body: JSON.stringify({ contractId, tracked }),
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				method: "POST",
			}
		);
		if (!response.ok) {
			return { ok: false, reason: await errorReason(response, TRACK_WORDS) };
		}
		const ids = parseTrackAnswer(await response.json().catch(() => null));
		if (!ids) {
			return { ok: false, reason: TRACK_WORDS.failed };
		}
		changes += 1;
		if (state.rotation) {
			setState({ rotation: withTracked(state.rotation, ids) });
		}
		return { ok: true };
	} catch {
		return { ok: false, reason: "No connection. Try again in a minute." };
	} finally {
		setState({ tracking: null });
	}
}

/**
 * Today's orders and this week's operations.
 *
 * @param authenticated Signed in: the answer carries the merc's progress and
 *   rerolls. Signed out: the same orders, read only.
 * @param enabled False to only read what another screen already asked for.
 */
export function useContractRotation(
	authenticated: boolean,
	enabled = true
): {
	refresh: () => void;
	reroll: (contractId: string) => Promise<RerollResult>;
	rerolling: string | null;
	rotation: ContractRotation | null;
	status: RotationStatus;
	track: (contractId: string, tracked: boolean) => Promise<TrackResult>;
	tracking: string | null;
} {
	const current = useSyncExternalStore(subscribe, read, readServer);

	useEffect(() => {
		if (!enabled) {
			return;
		}
		load(authenticated).catch(() => undefined);
		if (!authenticated) {
			return;
		}
		const timer = window.setInterval(() => {
			if (document.visibilityState === "visible") {
				load(authenticated).catch(() => undefined);
			}
		}, POLL_MS);
		const onShow = () => {
			if (document.visibilityState === "visible") {
				load(authenticated).catch(() => undefined);
			}
		};
		document.addEventListener("visibilitychange", onShow);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", onShow);
		};
	}, [authenticated, enabled]);

	// New orders the moment the old ones run out.
	const dailyReset = current.rotation?.daily.resetsAt;
	const weeklyReset = current.rotation?.weekly.resetsAt;
	useEffect(() => {
		const next = Math.min(
			dailyReset ? Date.parse(dailyReset) : Number.POSITIVE_INFINITY,
			weeklyReset ? Date.parse(weeklyReset) : Number.POSITIVE_INFINITY
		);
		if (!(enabled && Number.isFinite(next))) {
			return;
		}
		// A moment after the hour, so the API has turned over too.
		const wait = Math.min(
			Math.max(next - Date.now() + 3000, 1000),
			MAX_TIMEOUT
		);
		const timer = window.setTimeout(
			() => load(authenticated, true).catch(() => undefined),
			wait
		);
		return () => window.clearTimeout(timer);
	}, [authenticated, dailyReset, enabled, weeklyReset]);

	const refresh = useCallback(() => {
		load(authenticated, true).catch(() => undefined);
	}, [authenticated]);
	const reroll = useCallback(
		(contractId: string) => rerollOrder(authenticated, contractId),
		[authenticated]
	);

	const mine = current.authenticated === authenticated;
	return {
		refresh,
		reroll,
		rerolling: mine ? current.rerolling : null,
		rotation: mine ? current.rotation : null,
		status: mine ? current.status : "loading",
		track: trackOne,
		tracking: mine ? current.tracking : null,
	};
}
