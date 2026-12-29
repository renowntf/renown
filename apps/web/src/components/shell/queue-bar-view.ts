// The queue and live-match bar, as words (queue-status-bar.tsx).
// It reads the same party queue, lobby ticket and live match the lobby
// shows (renown-portal.tsx), so no fetch lives here and every line a
// player reads can be tested.

import type { LiveMatch, PartyQueue, QueueTicket } from "@renown/game-data";
import { isEndlessSurvival } from "@renown/game-data";

import { yourStanding } from "../portal/live-standing";
import { formatWait } from "../queue-lines";
import { etaWords } from "../queue-view";

/** Which way the bar looks: waiting, a held slot, or a match on. */
export type QueueBarTone = "wait" | "found" | "live";

export interface QueueBarView {
	/** Which queue the Cancel button leaves; null when there is none. */
	cancel: "party" | "ticket" | null;
	/** What that button says: the party's leader stops it for everyone. */
	cancelLabel: string;
	/** The ticking clock, apart from the words; null for none. */
	clock: string | null;
	/** What the clock counts, for a screen reader: "in the queue". */
	clockLabel: string;
	detail: string;
	/** The way back, at the end of the bar. */
	go: string;
	/** What a screen reader hears when the bar changes. No clock, so it is
	 * not read out again every second. */
	spoken: string;
	title: string;
	tone: QueueBarTone;
}

export interface QueueBarInput {
	live: LiveMatch | null;
	/** The map's name for the live match, when the map list knows it. */
	liveMapLabel: string | null;
	/** The mission the party queue found, when it found one. */
	missionTitle: string | null;
	now: number;
	party: PartyQueue | null;
	/** When the party answer was made, so a server's start counts down. */
	partyAt: string | null;
	/** True when the reader leads a party of two or more. */
	partyLead?: boolean;
	ticket: QueueTicket | null;
	/** The playlist the lobby ticket is on. */
	ticketPlaylist: string | null;
}

const BACK = "Back to Play";

function secondsSince(iso: string, now: number): number {
	const at = Date.parse(iso);
	return Number.isNaN(at) ? 0 : Math.max(0, (now - at) / 1000);
}

function secondsUntil(iso: string, now: number): number | null {
	const at = Date.parse(iso);
	return Number.isNaN(at) ? null : Math.max(0, (at - now) / 1000);
}

/** The parts that are there, by commas, the first word capitalised. */
function join(...parts: readonly (string | null | false)[]): string {
	const line = parts.filter(Boolean).join(", ");
	return line.charAt(0).toUpperCase() + line.slice(1);
}

function place(position: number): string | null {
	return position > 0 ? `place ${position} in line` : null;
}

const LIVE_TITLES: Partial<Record<LiveMatch["phase"], string>> = {
	lost: "Mission lost",
	won: "Mission won",
};

/** "Up in about 1:20" while a server starts; "" when nobody knows. */
function upIn(left: number | null): string {
	if (left === null) {
		return "";
	}
	return left > 1 ? `Up in about ${formatWait(left)}` : "Up any second now";
}

function liveView(live: LiveMatch, mapLabel: string | null): QueueBarView {
	// A mode without missions (Expeditions) goes by its map, once.
	const where =
		mapLabel && live.missionTitle && live.missionTitle !== mapLabel
			? `${live.missionTitle} on ${mapLabel}`
			: live.missionTitle || mapLabel || "";
	let wave = `wave ${live.wave}${live.waves ? ` of ${live.waves}` : ""}`;
	if (isEndlessSurvival(live)) {
		wave = "endless survival";
	}
	const title = LIVE_TITLES[live.phase] ?? "In match";
	// Still on TF2's team screen: that first, so a phone's short line has it.
	const standing = yourStanding(live);
	return {
		cancel: null,
		cancelLabel: "",
		clock: null,
		clockLabel: "",
		detail: standing
			? join(standing.toLowerCase(), where)
			: join(where, live.phase === "setup" ? "setting up" : wave),
		go: "Live match",
		spoken: `${title}: ${where}`,
		title,
		tone: "live",
	};
}

function partyView(
	queue: PartyQueue,
	at: string | null,
	now: number,
	mission: string | null,
	leads: boolean
): QueueBarView {
	const base = {
		cancel: "party" as const,
		cancelLabel: leads ? "Stop queue" : "Leave queue",
		go: BACK,
	};
	// The party's one queue clock, the same for every member, runs until the
	// match is ready (#106).
	const waited = {
		clock: formatWait(secondsSince(queue.joinedAt, now)),
		clockLabel: "in the queue",
	};
	switch (queue.stage) {
		case "searching":
			return {
				...base,
				...waited,
				detail: join(place(queue.position)),
				spoken: "Searching for a match",
				title: "Searching",
				tone: "wait",
			};
		case "starting": {
			const left =
				queue.etaSeconds === null
					? null
					: queue.etaSeconds - (at ? secondsSince(at, now) : 0);
			return {
				...base,
				...waited,
				detail: upIn(left),
				spoken: "A server is starting",
				title: "Starting a server",
				tone: "wait",
			};
		}
		case "preparing":
			return {
				...base,
				...waited,
				detail: join(mission, "your slots are held"),
				spoken: mission ? `Joining ${mission}` : "Joining the match",
				title: "Joining",
				tone: "found",
			};
		default: {
			const held = queue.match
				? secondsUntil(queue.match.expiresAt, now)
				: null;
			return {
				...base,
				clock: held === null ? null : formatWait(held),
				clockLabel: "left to join",
				detail: join(mission, "press Join Now on Play"),
				go: "Join on Play",
				spoken: mission
					? `Your match is ready: ${mission}. Press Join Now on Play.`
					: "Your match is ready. Press Join Now on Play.",
				title: "Match ready",
				tone: "found",
			};
		}
	}
}

function ticketView(
	ticket: QueueTicket,
	playlist: string | null,
	now: number
): QueueBarView {
	const base = {
		cancel: "ticket" as const,
		cancelLabel: "Leave queue",
		go: BACK,
	};
	if (ticket.stage === "ready" && ticket.match) {
		const held = secondsUntil(ticket.match.expiresAt, now);
		return {
			...base,
			clock: held === null ? null : formatWait(held),
			clockLabel: "left to join",
			detail: join("Your slot is held", "press Join on Play"),
			go: "Join on Play",
			spoken: "Your match is ready. Press Join on Play.",
			title: "Match ready",
			tone: "found",
		};
	}
	// A ready ticket without a slot is still searching, as on the lobby.
	if (ticket.stage === "starting") {
		return {
			...base,
			clock: null,
			clockLabel: "",
			detail: join(playlist, etaWords(ticket.etaSeconds)),
			spoken: "A server is starting",
			title: "Starting a server",
			tone: "wait",
		};
	}
	return {
		...base,
		clock: formatWait(secondsSince(ticket.joinedAt, now)),
		clockLabel: "in the queue",
		detail: join(playlist, place(Math.max(1, ticket.position))),
		spoken: playlist ? `Searching for ${playlist}` : "Searching",
		title: "Searching",
		tone: "wait",
	};
}

/**
 * What the bar shows, or null when the player is in no queue and no match.
 * A match on comes first, then the party queue, then the lobby ticket.
 */
export function queueBarView(input: QueueBarInput): QueueBarView | null {
	if (input.live) {
		return liveView(input.live, input.liveMapLabel);
	}
	if (input.party) {
		return partyView(
			input.party,
			input.partyAt,
			input.now,
			input.missionTitle,
			input.partyLead ?? false
		);
	}
	if (input.ticket) {
		return ticketView(input.ticket, input.ticketPlaylist, input.now);
	}
	return null;
}
