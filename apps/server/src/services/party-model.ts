import { Effect } from "effect";

import { ApiError, type DatabaseError } from "../errors";
import type { QueuePlayer } from "./queue";

/** The limits of parties, as an object so that tests can change them. */
export const partyTuning = {
	/** A player's cleared missions are read again after this long. */
	clearedMs: 30_000,
	/** A player can send this many invites in ten minutes. */
	invitesPerWindow: 20,
	/** A player can try this many invite codes in a minute. */
	codesPerMinute: 12,
	/** A player can suggest or take back this many missions in a minute. */
	wantsPerMinute: 30,
};
export const INVITE_WINDOW_MS = 600_000;
export const WANT_WINDOW_MS = 60_000;
export const CODE_WINDOW_MS = 60_000;
/** How many friends one answer lists. Steam names 100 accounts per call. */
export const LISTED_FRIENDS = 100;
/** Above this many remembered players the old entries are dropped. */
export const MEMORY = 2000;

/** The signed-in player behind a party request. */
export type PartyPlayer = QueuePlayer & {
	image: string | null;
	/** False before the servers open: the player can party up but not queue. */
	mayQueue: boolean;
};

/** A code of an invite link, an invite's party, or a Steam friend's party. */
export type PartyJoin =
	| { code: string }
	| { friend: string }
	| { partyId: string };

/** What the browser says when it asks for the party. */
export type StatusAsk = {
	/** True when nobody used the site for a while (INPUT_IDLE_MS). */
	idle?: boolean;
};

export type Failure = ApiError | DatabaseError;

export function refused(status: number, message: string) {
	return Effect.fail(new ApiError({ message, status }));
}

/**
 * When each player did one kind of action lately, to hold back a player who
 * does it too often. It forgets everyone when it holds MEMORY players.
 */
export function rateGate() {
	const memory = new Map<string, number[]>();
	return {
		/** Counts one action. False when the player did too many lately. */
		allow(key: string, now: number, windowMs: number, limit: number) {
			const recent = (memory.get(key) ?? []).filter(
				(at) => now - at < windowMs
			);
			if (recent.length >= limit) {
				return false;
			}
			if (memory.size >= MEMORY) {
				memory.clear();
			}
			memory.set(key, [...recent, now]);
			return true;
		},
		/** Notes one action as the player's only recent one. */
		restart(key: string, now: number) {
			memory.set(key, [now]);
		},
	};
}
