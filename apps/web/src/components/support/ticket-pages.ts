// A ticket list a page at a time, for the player's tickets and the control
// room's. "Show more" reads only the next page and adds it. A change of any
// ticket reads every open page again, so all of them stay true. No markup.

import type { ChatResult } from "../chat/chat-api";

/** One answer of a list. `next` is null on the last page. */
export interface TicketsPage {
	next: string | null;
	tickets: readonly { number: number }[];
}

export type ReadPage<P> = (
	before: string | null,
	signal: AbortSignal
) => Promise<ChatResult<P>>;

/** The list with its next page. A ticket that moved between the two reads is
 * on both: it stays where it was. */
export function withPage<P extends TicketsPage>(shown: P, more: P): P {
	const known = new Set(shown.tickets.map((ticket) => ticket.number));
	return {
		...more,
		tickets: [
			...shown.tickets,
			...more.tickets.filter((ticket) => !known.has(ticket.number)),
		],
	};
}

export interface TicketPager<P> {
	/** The next read adds a page. */
	more: () => void;
	read: (signal: AbortSignal) => Promise<ChatResult<P>>;
}

export function ticketPager<P extends TicketsPage>(
	readPage: ReadPage<P>
): TicketPager<P> {
	let opened = 1;
	let shown: P | null = null;
	let isAdding = false;
	let isReading = false;

	async function readNext(
		list: P,
		next: string,
		signal: AbortSignal
	): Promise<ChatResult<P>> {
		const more = await readPage(next, signal);
		return more.ok ? { data: withPage(list, more.data), ok: true } : more;
	}

	async function readOpened(signal: AbortSignal): Promise<ChatResult<P>> {
		let answer = await readPage(null, signal);
		for (let page = 1; page < opened; page++) {
			if (!(answer.ok && answer.data.next)) {
				break;
			}
			answer = await readNext(answer.data, answer.data.next, signal);
		}
		return answer;
	}

	return {
		more() {
			if (isReading) {
				// The read that follows this one reads every open page.
				opened += 1;
			} else {
				isAdding = true;
			}
		},
		async read(signal) {
			const next = isAdding ? shown?.next : null;
			isAdding = false;
			isReading = true;
			const answer =
				shown && next
					? await readNext(shown, next, signal)
					: await readOpened(signal);
			isReading = false;
			if (answer.ok) {
				shown = answer.data;
				opened += next ? 1 : 0;
			}
			return answer;
		},
	};
}
