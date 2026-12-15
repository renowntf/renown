// The rules of the phone order dock (order-dock.tsx), kept free of the
// browser so they are tested on their own: what the ticket's top line says
// and how its clock is laid out. The open sheet is the bottom drawer.

import type { PartyQueue } from "@renown/game-data";

import { type QueueTicketLine, queueTicketLine } from "../queue-lines";

/** The ticket's top line, over the mission: the queue while the party is
 *  in one, else the playlist name, else nothing (the mission line names the
 *  playlist itself). */
export type DockTicketTop =
	| { kind: "queue"; line: QueueTicketLine }
	| { kind: "list"; text: string }
	| null;

/**
 * What the closed ticket shows over the mission. A running queue takes the
 * playlist name's place, so its clock stays in sight with the sheet closed;
 * the mission line under it does not change.
 * @param queue the party's queue, null when it is in none
 * @param list the playlist over the mission, null when there is none
 * @param now the page's clock, in milliseconds
 */
export function dockTicketTop(
	queue: PartyQueue | null,
	list: string | null,
	now: number
): DockTicketTop {
	if (queue) {
		return { kind: "queue", line: queueTicketLine(queue, now) };
	}
	return list ? { kind: "list", text: list } : null;
}

/** One place of a clock on the ticket: a digit stands in a cell as wide as
 *  the widest digit, since the Renown faces have no tabular figures. `place`
 *  counts from the right, so a cell keeps its key when the clock grows. */
export interface ClockCell {
	char: string;
	digit: boolean;
	place: number;
}

export function clockCells(clock: string): readonly ClockCell[] {
	const chars = [...clock];
	return chars.map((char, index) => ({
		char,
		digit: char >= "0" && char <= "9",
		place: chars.length - index,
	}));
}
