"use client";

// The lobby and the player's ticket for the portal. The lobby is public and
// refreshed every 15 seconds while the tab is visible. A ticket is polled
// every 4 seconds, also in a hidden tab, because the API passes over a ticket
// nobody polled for 30 seconds. A browser slows the timers of a tab that has
// been hidden for minutes, down to one a minute: such a ticket keeps its
// place and gets its turn at its next poll. An API older than the queue
// answers 404 and the screen behaves as it did before. An account without
// Steam is told once (`steam`, lib/steam-required.ts) and not asked again.

import { env } from "@renown/env/web";
import {
	isServersClosed,
	type LobbyState,
	type PlaylistId,
	type QueueStatus,
	type QueueTicket,
	SERVERS_CLOSED,
} from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { limited } from "@/lib/request-limit";
import { type SteamFeature, steamRequiredOf } from "@/lib/steam-required";

import { mayHaveWorked } from "./party-request";
import { onPresenceChange, onQueueChange } from "./presence-push";
import {
	errorText,
	parseLobby,
	parseQueueStatus,
	tellsTicket,
} from "./queue-view";

const LOBBY_EVERY_MS = 15_000;
const TICKET_EVERY_MS = 4000;

export interface QueueHandle {
	join: (playlistId: PlaylistId) => Promise<void>;
	leave: () => Promise<void>;
	lobby: LobbyState | null;
	pending: boolean;
	/** Set when the API said this account needs Steam to queue. */
	steam: SteamFeature | null;
	ticket: QueueTicket | null;
}

interface QueueAnswer {
	/** The API's refusal while play is shut (game-data server-status.ts). */
	closed: boolean;
	error: string | null;
	httpStatus: number;
	status: QueueStatus | null;
	steam: SteamFeature | null;
}

function isAbort(error: unknown): boolean {
	return error instanceof Error && error.name === "AbortError";
}

/** One call to a queue endpoint. Throws only when the API is unreachable. */
async function callQueue(
	path: string,
	signal: AbortSignal | undefined,
	init: { body?: string; method: "GET" | "POST" }
): Promise<QueueAnswer> {
	const response = await fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
		body: init.body,
		cache: "no-store",
		credentials: "include",
		headers: init.body ? { "Content-Type": "application/json" } : undefined,
		method: init.method,
		signal: limited(signal),
	});
	const body: unknown = await response.json().catch(() => null);
	return {
		closed: isServersClosed(response.status, body),
		error: errorText(body),
		httpStatus: response.status,
		status: response.ok ? parseQueueStatus(body) : null,
		steam: steamRequiredOf(response.status, body),
	};
}

export function useQueue(authenticated: boolean): QueueHandle {
	const [lobby, setLobby] = useState<LobbyState | null>(null);
	const [ticket, setTicket] = useState<QueueTicket | null>(null);
	const [pending, setPending] = useState(false);
	const [steam, setSteam] = useState<SteamFeature | null>(null);
	// False until the API said once whether the player holds a ticket, and
	// again after a join or leave whose answer got lost.
	const [synced, setSynced] = useState(false);
	// Aborts a join or leave still in flight when the screen goes away.
	const mutationRef = useRef<AbortController | null>(null);
	const busyRef = useRef(false);
	const pollingRef = useRef(false);
	// Bumped around every join and leave, so a poll that started before one
	// cannot bring back the ticket it replaced.
	const epochRef = useRef(0);
	const hasTicket = authenticated && ticket !== null;

	useEffect(() => {
		const controller = new AbortController();
		mutationRef.current = controller;
		return () => {
			controller.abort();
			mutationRef.current = null;
		};
	}, []);

	// The public lobby, only while there is no ticket: every queue answer
	// carries the lobby too.
	useEffect(() => {
		if (hasTicket) {
			return;
		}
		const controller = new AbortController();
		let inFlight = false;
		async function refreshLobby() {
			if (document.visibilityState === "hidden" || inFlight) {
				return;
			}
			inFlight = true;
			try {
				const response = await fetch(
					new URL("/api/renown/lobby", env.NEXT_PUBLIC_SERVER_URL),
					{ cache: "no-store", signal: limited(controller.signal) }
				);
				if (response.status === 404) {
					setLobby(null);
					return;
				}
				if (!response.ok) {
					return;
				}
				const next = parseLobby(await response.json().catch(() => null));
				if (next) {
					setLobby(next);
				}
			} catch {
				// Unreachable or aborted: keep the last lobby, the timer tries again.
			} finally {
				inFlight = false;
			}
		}
		void refreshLobby();
		const interval = window.setInterval(refreshLobby, LOBBY_EVERY_MS);
		document.addEventListener("visibilitychange", refreshLobby);
		const stopPresence = onPresenceChange(() => void refreshLobby());
		return () => {
			controller.abort();
			window.clearInterval(interval);
			document.removeEventListener("visibilitychange", refreshLobby);
			stopPresence();
		};
	}, [hasTicket]);

	// Reads refs and setters only, so one function serves every render.
	const pollQueue = useCallback(async (signal: AbortSignal): Promise<void> => {
		if (pollingRef.current) {
			return;
		}
		pollingRef.current = true;
		const epoch = epochRef.current;
		try {
			const answer = await callQueue("/api/renown/queue", signal, {
				method: "GET",
			});
			if (epoch !== epochRef.current) {
				return;
			}
			if (tellsTicket(answer.httpStatus)) {
				setSynced(true);
			}
			if (answer.steam) {
				setSteam(answer.steam);
				setTicket(null);
				return;
			}
			if (
				answer.closed ||
				answer.httpStatus === 401 ||
				answer.httpStatus === 404
			) {
				setTicket(null);
				return;
			}
			if (answer.status) {
				setLobby(answer.status.lobby);
				setTicket(answer.status.ticket);
			}
		} catch {
			// Unreachable or aborted: keep the ticket, the next poll tells.
		} finally {
			pollingRef.current = false;
		}
	}, []);

	// The ticket: asked for when the player is known, so a reload keeps the
	// place in the queue, and again until the API answered once. Then every
	// 4 seconds while there is one.
	useEffect(() => {
		if (!authenticated) {
			setSynced(false);
			return;
		}
		if (synced) {
			return;
		}
		const controller = new AbortController();
		void pollQueue(controller.signal);
		const interval = window.setInterval(
			() => void pollQueue(controller.signal),
			TICKET_EVERY_MS
		);
		return () => {
			controller.abort();
			window.clearInterval(interval);
		};
	}, [authenticated, pollQueue, synced]);

	useEffect(() => {
		if (!hasTicket) {
			return;
		}
		const controller = new AbortController();
		const interval = window.setInterval(
			() => void pollQueue(controller.signal),
			TICKET_EVERY_MS
		);
		// On the server: the held slot is taken, the bar says so at once.
		const stopPresence = onPresenceChange(
			() => void pollQueue(controller.signal)
		);
		// A match was found, or the server of one is up.
		const stopQueue = onQueueChange(() => void pollQueue(controller.signal));
		return () => {
			controller.abort();
			window.clearInterval(interval);
			stopPresence();
			stopQueue();
		};
	}, [hasTicket, pollQueue]);

	async function send(path: string, body: string | undefined): Promise<void> {
		if (busyRef.current) {
			return;
		}
		busyRef.current = true;
		epochRef.current += 1;
		setPending(true);
		try {
			const answer = await callQueue(path, mutationRef.current?.signal, {
				body,
				method: "POST",
			});
			if (answer.status) {
				setLobby(answer.status.lobby);
				setTicket(answer.status.ticket);
				return;
			}
			if (answer.steam) {
				setSteam(answer.steam);
				setTicket(null);
				return;
			}
			if (answer.closed) {
				setTicket(null);
				toast(SERVERS_CLOSED);
				return;
			}
			if (answer.httpStatus === 401) {
				setTicket(null);
			}
			if (mayHaveWorked(answer.httpStatus)) {
				setSynced(false);
			}
			toast.error(
				answer.error ??
					(answer.httpStatus === 401
						? "Sign in with Steam to queue"
						: "The queue did not answer. Try again in a moment.")
			);
		} catch (error) {
			if (!isAbort(error)) {
				// The API may have done it all the same: ask for the ticket.
				setSynced(false);
				toast.error("Could not reach the queue. Try again in a moment.");
			}
		} finally {
			epochRef.current += 1;
			busyRef.current = false;
			setPending(false);
		}
	}

	return {
		join: (playlistId) =>
			send("/api/renown/queue", JSON.stringify({ playlistId })),
		// The API takes JSON only, so no other site can send this for a player.
		leave: () => send("/api/renown/queue/leave", "{}"),
		lobby,
		pending,
		steam: authenticated ? steam : null,
		ticket: authenticated ? ticket : null,
	};
}
