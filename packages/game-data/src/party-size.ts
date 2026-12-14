// How many mercs a party can hold, from what it queues for: the team of the
// one mission it picked, or the biggest team any of its picks (or, with
// nothing picked, any mission on now) takes, never more than the admin's
// cap. The API caps invites and joins with it and refuses picks and queues
// the party does not fit; the site shows the same numbers and reasons.

import {
	PARTY_MAX_MEMBERS,
	type PartyFit,
	partyFit,
	type QueueSelection,
	STOCK_TEAM_SIZE,
	teamSize,
} from "./party";
import type { PlaylistEntry, PlaylistState } from "./playlist-types";

/**
 * What the party's size follows:
 * - `mission`: the one mission it picked;
 * - `picks`: the biggest team of the missions it picked;
 * - `any`: nothing picked, so the biggest team of any mission on now.
 */
export type PartyCapacityScope = "any" | "mission" | "picks";

export interface PartyCapacity {
	scope: PartyCapacityScope;
	/** The most mercs the party can hold. */
	seats: number;
	/** The picked mission's title when `scope` is `mission`; null otherwise. */
	title: string | null;
}

/** A playlist's window as the size rules read it. */
export function windowFit(state: PlaylistState, partySize: number): PartyFit {
	return partyFit(
		{
			dropIn: state.playlist.dropIn,
			label: state.playlist.label,
			maxPlayers: state.playlist.maxPlayers,
			minPlayers: state.playlist.minPlayers,
			modifiers: state.current.modifiers,
		},
		partySize
	);
}

function windowSeats(state: PlaylistState): number {
	return teamSize({
		dropIn: state.playlist.dropIn,
		maxPlayers: state.playlist.maxPlayers,
		modifiers: state.current.modifiers,
	});
}

interface PickedEntry {
	entry: PlaylistEntry;
	state: PlaylistState;
}

/** The picks of `selection` that are on now, each with its playlist. */
function pickedOnNow(
	states: readonly PlaylistState[],
	selection: Pick<QueueSelection, "entryIds">
): PickedEntry[] {
	const picked: PickedEntry[] = [];
	for (const state of states) {
		for (const entry of state.current.entries) {
			if (selection.entryIds.includes(entry.id)) {
				picked.push({ entry, state });
			}
		}
	}
	return picked;
}

/**
 * The most mercs a party can hold while it queues for `selection`: the team
 * of its one pick, the biggest team of its picks, or with nothing picked the
 * biggest team of any mission on now. `maxMembers` is the admin's cap.
 */
export function partyCapacity(
	states: readonly PlaylistState[],
	selection: Pick<QueueSelection, "entryIds">,
	maxMembers: number = PARTY_MAX_MEMBERS
): PartyCapacity {
	const picked = pickedOnNow(states, selection);
	const pool =
		picked.length > 0
			? picked.map((pick) => pick.state)
			: states.filter((state) => state.current.entries.length > 0);
	const largest = pool.reduce(
		(most, state) => Math.max(most, windowSeats(state)),
		0
	);
	const seats = Math.max(
		1,
		Math.min(largest > 0 ? largest : STOCK_TEAM_SIZE, Math.trunc(maxMembers))
	);
	const [only] = picked;
	if (picked.length === 1 && only) {
		return { scope: "mission", seats, title: only.entry.title };
	}
	return { scope: picked.length > 0 ? "picks" : "any", seats, title: null };
}

export interface UnfitPick {
	entryId: string;
	/** The short line: "Up to 6 mercs; your party has 8". */
	reason: string;
	title: string;
}

/**
 * The missions of `selection` that are on now and that a party of
 * `partySize` cannot play: its team is too small for the party. A party
 * smaller than a mission's minimum still fits: the queue seats others with
 * it (partyFit's `fillFromQueue`).
 */
export function unfitPicks(
	states: readonly PlaylistState[],
	selection: Pick<QueueSelection, "entryIds">,
	partySize: number
): readonly UnfitPick[] {
	return pickedOnNow(states, selection).flatMap(({ entry, state }) => {
		const fit = windowFit(state, partySize);
		return fit.ok
			? []
			: [
					{
						entryId: entry.id,
						reason:
							fit.reason ??
							`Up to ${fit.teamSize} mercs; your party has ${Math.trunc(partySize)}`,
						title: entry.title,
					},
				];
	});
}

/** The API's answer to a pick or a queue the party does not fit. */
export function unfitPickRefusal(pick: UnfitPick): string {
	return `${pick.title}: ${pick.reason.charAt(0).toLowerCase()}${pick.reason.slice(1)}. Untick it or pick a bigger mission.`;
}

/** What the party's size follows, in a few words for the party line. */
export function capacityNote(capacity: PartyCapacity): string | null {
	if (capacity.scope === "any") {
		return "the most any mission takes";
	}
	return capacity.scope === "picks" ? "the most your picks take" : null;
}

/** The API's answer to an invite or a join past the party's capacity. */
export function partyFullRefusal(
	capacity: PartyCapacity,
	whose: "That" | "The"
): string {
	let why = `no mission on now takes more than ${capacity.seats} mercs`;
	if (capacity.scope === "mission" && capacity.title) {
		why = `${capacity.title} takes up to ${capacity.seats} mercs`;
	} else if (capacity.scope === "picks") {
		why = `its picked missions take up to ${capacity.seats} mercs`;
	}
	return `${whose} party is full: ${why}.`;
}
