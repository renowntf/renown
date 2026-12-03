// What the home lobby stands in its room. No markup here, so it can be
// tested on its own.

import type { LineupMerc, LineupOpenSlot } from "../squad/lineup-types";

/** The fewest places the lobby stands: you with a place on each side. */
export const LOBBY_MIN_PLACES = 3;

/**
 * The open places the lobby shows beside the squad. Every invite still out
 * keeps its place. Of the empty ones there is always one to invite into, and
 * as many more as bring the room to LOBBY_MIN_PLACES: a full row of empty
 * outlines would only push the mercs who are here apart.
 */
export function lobbyOpenPlaces(
	open: readonly LineupOpenSlot[],
	mercCount: number
): readonly LineupOpenSlot[] {
	const pending = open.filter((place) => place.pending);
	const empty = open.filter((place) => !place.pending);
	const taken = mercCount + pending.length;
	const wanted = Math.max(1, LOBBY_MIN_PLACES - taken);
	return [...pending, ...empty.slice(0, wanted)];
}

/** The merc a visitor sees before the API knows their party: themselves, or
 * for a guest a stock Heavy holding the place. */
export function soloMerc(
	you: { image: string | null; name: string } | null
): LineupMerc {
	return you
		? {
				avatarUrl: you.image,
				classId: "soldier",
				displayName: you.name,
				key: "you",
				you: true,
			}
		: {
				classId: "heavy",
				displayName: "Your merc",
				key: "guest",
				status: { label: "Sign in to enlist", tone: "away" },
				you: true,
			};
}
