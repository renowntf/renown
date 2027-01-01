// The queue on the order sheet, as words. Turns the lobby and the player's
// ticket into what the Play block shows: which state, the line under the
// button, the detail under it and the button labels. No markup and no fetch
// live here, so every sentence a player reads can be tested.

import type {
	LobbyPlaylist,
	LobbyState,
	PlaylistId,
	QueueStatus,
	QueueTicket,
} from "@renown/game-data";
import {
	canQueue,
	type SteamFeature,
	steamRequiredLine,
} from "@renown/game-data";

/**
 * - `ready`, `searching`, `starting`: the ticket is on this playlist.
 * - `elsewhere`: the ticket is on another playlist.
 * - `find`: no ticket, no open slot, and the queue can find one.
 * - `none`: nothing for the queue to do; the Play block stays as it was.
 */
export type QueueViewState =
	| "ready"
	| "searching"
	| "starting"
	| "elsewhere"
	| "find"
	| "none";

export interface QueueView {
	/**
	 * What a screen reader is told when the state changes. It holds no clock,
	 * so it is not read out again every second.
	 */
	announce: string;
	/** Label of the big button, or null when there is none. */
	buttonLabel: string | null;
	/** With `signIn`: the player is signed in, and only Steam is missing. */
	connectSteam: boolean;
	/** Where TF2 joins when the player presses Join. */
	connectAddress: string | null;
	detail: string;
	/** The small line inside the big button. */
	headline: string;
	/** The small button under the detail: leave, or move the ticket here. */
	secondaryLabel: string | null;
	/** Seconds the held slot has left; null unless a slot is held. */
	secondsLeft: number | null;
	/** True when Steam comes first: a guest, or an account without Steam. */
	signIn: boolean;
	state: QueueViewState;
}

export interface QueueViewInput {
	authenticated: boolean;
	hasJoinableServer: boolean;
	lobby: LobbyState | null;
	now: number;
	/** Label of the playlist the ticket is on, when that is another one. */
	otherPlaylistLabel: string | null;
	playlistId: PlaylistId;
	playlistLabel: string;
	/** Set when the API said this account needs Steam to queue. */
	steam?: SteamFeature | null;
	ticket: QueueTicket | null;
}

const MAX_NAMES = 5;

const NOTHING: QueueView = {
	announce: "",
	buttonLabel: null,
	connectAddress: null,
	connectSteam: false,
	detail: "",
	headline: "",
	secondaryLabel: null,
	secondsLeft: null,
	signIn: false,
	state: "none",
};

/** "1:05" for 65 seconds. */
export function formatSlotClock(seconds: number): string {
	const total = Math.max(0, Math.floor(seconds));
	const minutes = Math.floor(total / 60);
	return `${minutes}:${String(total % 60).padStart(2, "0")}`;
}

export function secondsUntil(iso: string, now: number): number {
	const at = Date.parse(iso);
	if (Number.isNaN(at)) {
		return 0;
	}
	return Math.max(0, Math.ceil((at - now) / 1000));
}

/** "about 3 min", "under a minute", or "almost ready" when nobody knows. */
export function etaWords(etaSeconds: number | null): string {
	if (etaSeconds === null || etaSeconds <= 0) {
		return "almost ready";
	}
	if (etaSeconds < 60) {
		return "under a minute";
	}
	return `about ${Math.ceil(etaSeconds / 60)} min`;
}

function mercCount(count: number): string {
	return count === 1 ? "1 merc is waiting" : `${count} mercs are waiting`;
}

/**
 * "3 mercs are waiting: Heavy, Medic, Scout." with at most five names. The
 * list holds the player too, so one name means nobody else waits.
 */
export function waitingLine(mercs: readonly string[]): string {
	if (mercs.length <= 1) {
		return "You are the only merc waiting so far.";
	}
	const names = mercs.slice(0, MAX_NAMES).join(", ");
	const more = mercs.length - MAX_NAMES;
	return `${mercCount(mercs.length)}: ${names}${more > 0 ? ` and ${more} more` : ""}.`;
}

function findDetail(entry: LobbyPlaylist): string {
	let detail: string;
	if (entry.fleet === "starting") {
		detail = "A server is starting. Press Play to take a slot on it.";
	} else if (entry.servers > 0 && entry.openSlots > 0) {
		detail = "A server has room. Press Play to take a slot on it.";
	} else if (entry.servers > 0) {
		detail = "Every server is full. Press Play to wait for the next open slot.";
	} else if (entry.fleet === "idle") {
		detail =
			"No server is up. Press Play and one starts for you. That takes a few minutes.";
	} else if (entry.fleet === "off") {
		// Only the busy servers of the pool are left (canQueue).
		detail =
			"Every server is mid-run. Press Play to take the first one that frees up.";
	} else {
		detail = "Every server is in use. Press Play to wait for a slot.";
	}
	return entry.queued > 0 ? `${detail} ${mercCount(entry.queued)}.` : detail;
}

/**
 * Why a merc in line waits longer than usual, or null: every server that
 * could run the playlist is mid-run, or none can run it any more (the last
 * one went offline after they queued). They keep their place either way.
 */
function waitReason(entry: LobbyPlaylist | null): string | null {
	if (!entry || entry.servers > 0) {
		return null;
	}
	if (!canQueue(entry)) {
		return "No server can run this playlist right now. You keep your place, or pick another playlist to play sooner.";
	}
	return entry.fleet === "off"
		? "Every server is mid-run. You get the first one that frees up."
		: null;
}

/**
 * Whether a merc who picks another playlist gets a slot on it now: a server
 * runs it or can take it over, with more open slots than mercs waiting for
 * them. Without its lobby entry, a joinable server in the list says so.
 */
export function hasRoom(
	entry: LobbyPlaylist | null,
	joinableServer: boolean
): boolean {
	if (!entry) {
		return joinableServer;
	}
	return entry.servers > 0 && entry.openSlots > entry.queued;
}

export function lobbyEntry(
	lobby: LobbyState | null,
	playlistId: PlaylistId
): LobbyPlaylist | null {
	return (
		lobby?.playlists.find((entry) => entry.playlistId === playlistId) ?? null
	);
}

export function queueView(input: QueueViewInput): QueueView {
	const { ticket } = input;
	if (ticket && ticket.playlistId !== input.playlistId) {
		const other = input.otherPlaylistLabel ?? "other";
		const held = ticket.stage === "ready" && ticket.match;
		return {
			...NOTHING,
			announce: held
				? `Your ${other} slot is held. Open ${other} to join it.`
				: `In the ${other} queue`,
			buttonLabel: "Play",
			detail: held
				? `Your ${other} slot is held for ${formatSlotClock(secondsUntil(ticket.match?.expiresAt ?? "", input.now))}. Open ${other} to join it.`
				: "You can wait in one queue at a time.",
			headline: `In the ${other} queue`,
			secondaryLabel: `Queue for ${input.playlistLabel} instead`,
			state: "elsewhere",
		};
	}
	if (ticket?.stage === "ready" && ticket.match) {
		const secondsLeft = secondsUntil(ticket.match.expiresAt, input.now);
		return {
			...NOTHING,
			announce: "Your slot is held. Press Join to open TF2.",
			buttonLabel: "Join",
			connectAddress: ticket.match.connectAddress,
			detail: `Nothing opened? Start Steam, or type "connect ${ticket.match.connectAddress}" in the TF2 console.`,
			headline: `Slot held for ${formatSlotClock(secondsLeft)}`,
			secondaryLabel: "Leave queue",
			secondsLeft,
			state: "ready",
		};
	}
	if (ticket) {
		// A ready ticket without a slot is treated as still searching.
		const starting = ticket.stage === "starting";
		const headline = starting
			? `Starting a server, ${etaWords(ticket.etaSeconds)}`
			: `Waiting for a slot, place ${Math.max(1, ticket.position)}`;
		const why = starting
			? null
			: waitReason(lobbyEntry(input.lobby, input.playlistId));
		return {
			...NOTHING,
			announce: headline,
			buttonLabel: "In queue",
			detail: why
				? `${waitingLine(ticket.mercs)} ${why}`
				: waitingLine(ticket.mercs),
			headline,
			secondaryLabel: "Leave queue",
			state: starting ? "starting" : "searching",
		};
	}
	if (input.hasJoinableServer) {
		return NOTHING;
	}
	const entry = lobbyEntry(input.lobby, input.playlistId);
	if (!(entry && canQueue(entry))) {
		return NOTHING;
	}
	return findView(entry, input);
}

/**
 * No ticket, and the queue can find a slot: Play, or the sign-in first for a
 * guest and for an account without Steam.
 */
function findView(entry: LobbyPlaylist, input: QueueViewInput): QueueView {
	let headline = "Find a match";
	let detail = findDetail(entry);
	if (input.steam) {
		headline = steamRequiredLine(input.steam);
		// Play is off until Steam is linked, so the line says that step first.
		detail = detail.replace("Press Play", "Connect Steam, then press Play");
	} else if (!input.authenticated) {
		headline = "Sign in with Steam to queue";
		detail = detail.replace("Press Play", "Sign in, then press Play");
	}
	return {
		...NOTHING,
		buttonLabel: "Play",
		connectSteam: Boolean(input.steam),
		detail,
		headline,
		signIn: Boolean(input.steam) || !input.authenticated,
		state: "find",
	};
}

/* ------------------------------------------------------------------------ */
/* Answers from the API                                                      */
/* ------------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

/** The lobby, or null when the answer is not one. */
export function parseLobby(value: unknown): LobbyState | null {
	if (!(isRecord(value) && Array.isArray(value.playlists))) {
		return null;
	}
	return value as unknown as LobbyState;
}

/** A queue answer, or null when the answer is not one. */
export function parseQueueStatus(value: unknown): QueueStatus | null {
	if (!isRecord(value)) {
		return null;
	}
	const lobby = parseLobby(value.lobby);
	const ticket = value.ticket;
	if (!lobby || ticket === undefined) {
		return null;
	}
	if (
		ticket !== null &&
		!(isRecord(ticket) && typeof ticket.stage === "string")
	) {
		return null;
	}
	return { lobby, ticket: ticket as QueueTicket | null };
}

/**
 * Whether an answer to "do I hold a ticket?" settles it. The API in trouble
 * (5xx) or too busy to look (429) does not: the ticket may still be there.
 */
export function tellsTicket(httpStatus: number): boolean {
	return httpStatus < 500 && httpStatus !== 429;
}

/** The error text of a failed answer, if it has one. */
export function errorText(value: unknown): string | null {
	return isRecord(value) && typeof value.error === "string" && value.error
		? value.error
		: null;
}
