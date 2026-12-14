// The mission picker: every entry of the playlists on screen, grouped by
// playlist with whether the party fits, the checkboxes and what the queue
// will look for in words.

import type {
	PartyMember,
	PlaylistDefinition,
	PlaylistEntry,
	PlaylistState,
	QueueSelection,
	ResolvedSelection,
} from "@renown/game-data";
import { type PartyFit, QUEUE_MAX_ENTRIES, windowFit } from "@renown/game-data";

export interface PickGroup {
	entries: readonly PlaylistEntry[];
	/** Whether a party of this size can queue for the playlist today. */
	fit: PartyFit;
	playlist: PlaylistDefinition;
}

/**
 * Every entry of the current window of every playlist shown, by playlist,
 * with whether a party of `partySize` mercs fits its team today.
 */
export function pickGroups(
	playlists: readonly PlaylistState[],
	partySize = 1
): readonly PickGroup[] {
	return playlists
		.filter((state) => state.current.entries.length > 0)
		.map((state) => ({
			entries: state.current.entries,
			fit: windowFit(state, partySize),
			playlist: state.playlist,
		}));
}

/** The entries the party can queue for: those of playlists it fits. */
export function pickableIds(groups: readonly PickGroup[]): readonly string[] {
	return groups
		.filter((group) => group.fit.ok)
		.flatMap((group) => group.entries.map((entry) => entry.id));
}

/** The entry with this id, from the groups on screen. */
export function findPickEntry(
	groups: readonly PickGroup[],
	entryId: string | null
): PlaylistEntry | null {
	if (!entryId) {
		return null;
	}
	for (const group of groups) {
		const entry = group.entries.find((candidate) => candidate.id === entryId);
		if (entry) {
			return entry;
		}
	}
	return null;
}

/**
 * The picked ids after a checkbox changed, in the order of `available`.
 * Ids that are not pickable any more (a past rotation) are dropped, and the
 * list never grows past QUEUE_MAX_ENTRIES.
 */
export function togglePicks(
	picked: readonly string[],
	available: readonly string[],
	ids: readonly string[],
	on: boolean
): readonly string[] {
	const next = new Set(picked.filter((id) => available.includes(id)));
	for (const id of ids) {
		if (!on) {
			next.delete(id);
		} else if (next.size < QUEUE_MAX_ENTRIES && available.includes(id)) {
			next.add(id);
		}
	}
	return available.filter((id) => next.has(id));
}

/**
 * How many pickable `ids` a tick asked for that `next` (the picks after
 * togglePicks) does not hold: the ones QUEUE_MAX_ENTRIES left out. The
 * picker says so in words instead of dropping them without a word.
 */
export function picksLeftOut(
	next: readonly string[],
	available: readonly string[],
	ids: readonly string[]
): number {
	return ids.filter((id) => available.includes(id) && !next.includes(id))
		.length;
}

/**
 * What a click on a board stamp does. Jia Wei, 13 Dec 2026: a stamp click
 * picks the map, it never queues it. When the stamp has a Queue tick the
 * player can use (the leader, or a player on their own, out of the queue, on
 * a mission the party fits), the click flips that tick, as the box does.
 * Otherwise it only shows the mission on the order sheet. At the most one
 * queue can name, an untick still works and a tick adds nothing: the board
 * says why (board-picks.tsx).
 */
export type StampClick = { kind: "tick"; on: boolean } | { kind: "view" };

export function stampClick(
	entryId: string,
	picks: {
		available: readonly string[];
		ids: readonly string[];
		locked: boolean;
	} | null
): StampClick {
	if (!picks || picks.locked || !picks.available.includes(entryId)) {
		return { kind: "view" };
	}
	return { kind: "tick", on: !picks.ids.includes(entryId) };
}

/** How a playlist's "all" box reads: every entry, some, or none picked. */
export function groupPickState(
	picked: readonly string[],
	group: PickGroup
): "all" | "none" | "some" {
	const ids = group.entries.map((entry) => entry.id);
	const on = ids.filter((id) => picked.includes(id)).length;
	if (on === 0) {
		return "none";
	}
	return on === ids.length ? "all" : "some";
}

/**
 * True for an entry the "only uncompleted" switch leaves out: one the queue
 * would look at, but every member has cleared.
 */
export function pickSkipped(
	entryId: string,
	selection: QueueSelection,
	resolved: ResolvedSelection,
	picked: readonly string[]
): boolean {
	if (selection.pick !== "uncompleted" || resolved.allCleared) {
		return false;
	}
	const candidate = picked.length === 0 || picked.includes(entryId);
	return candidate && !resolved.entryIds.includes(entryId);
}

/**
 * How a stamp shows on the board, so the stamps always agree with the
 * "Queues N missions" line over them:
 * - "ticked": the leader ticked it and the queue takes it;
 * - "auto": nothing is ticked and "only uncompleted" is on, so the queue
 *   draws it by itself;
 * - "skipped": ticked, but every member cleared it, so "only uncompleted"
 *   leaves it out;
 * - null: the queue does not draw it (or draws any mission).
 * `picked` is the ticked ids still on the board; `resolved` comes from
 * resolveSelection over the same board.
 */
export type QueueMark = "auto" | "skipped" | "ticked" | null;

export function queueMark(
	entryId: string,
	selection: QueueSelection,
	resolved: ResolvedSelection,
	picked: readonly string[]
): QueueMark {
	if (picked.includes(entryId)) {
		return pickSkipped(entryId, selection, resolved, picked)
			? "skipped"
			: "ticked";
	}
	return picked.length === 0 && resolved.entryIds.includes(entryId)
		? "auto"
		: null;
}

/** The members who cleared this entry. */
export function clearedBy(
	entryId: string,
	members: readonly PartyMember[]
): readonly PartyMember[] {
	return members.filter((member) => member.cleared.includes(entryId));
}

function missions(total: number): string {
	return `${total} mission${total === 1 ? "" : "s"}`;
}

/**
 * What the queue will look for, in words, from `resolveSelection`:
 * "Queues 3 missions", "Any mission".
 */
export function queueSummary(
	selection: QueueSelection,
	resolved: ResolvedSelection
): { detail: string; title: string } {
	if (resolved.allCleared) {
		return {
			detail: "All cleared",
			title:
				resolved.entryIds.length > 0
					? `Queues ${missions(resolved.entryIds.length)}`
					: "Any mission",
		};
	}
	if (resolved.entryIds.length === 0) {
		return {
			detail: "",
			title: "Any mission",
		};
	}
	return {
		detail: selection.pick === "uncompleted" ? "Uncompleted only" : "",
		title: `Queues ${missions(resolved.entryIds.length)}`,
	};
}
