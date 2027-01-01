import type { TicketCounts } from "@renown/game-data";
import type { Db, Filter } from "mongodb";

import type { StoredTicket, TicketSource, TicketStatus } from "./ticket-model";
import { TICKETS } from "./ticket-store";

// The ticket lists, a page at a time: a player's own and the control room's.
// A page ends with a cursor when there is more, and the next page starts
// after it.

/** Tickets one page of a list holds. */
export const LIST_MAX = 100;

/** Whose ticket a reader is: their site account, its Steam id and the
 * Discord account linked to that Steam id now. */
export interface TicketOwner {
	discordUserId?: string | null;
	steamId?: string | null;
	userIds?: readonly unknown[];
}

export function ownsTicket(ticket: StoredTicket, owner: TicketOwner): boolean {
	if (owner.steamId && ticket.steamId === owner.steamId) {
		return true;
	}
	if (owner.discordUserId && ticket.discordUserId === owner.discordUserId) {
		return true;
	}
	return (owner.userIds ?? []).some(
		(id) => ticket.userId !== null && String(id) === ticket.userId
	);
}

/** The last ticket of a page. */
export interface TicketCursor {
	at: Date;
	number: number;
}

const CURSOR = /^(\d{1,15})-(\d{1,9})$/;

/** A page's `next` as the address gives it back; anything else is null. */
export function cursorOf(value: string | undefined): TicketCursor | null {
	const [, at, number] = CURSOR.exec(value ?? "") ?? [];
	return at && number
		? { at: new Date(Number(at)), number: Number(number) }
		: null;
}

export interface TicketPage {
	/** Where the next page starts; null when this is the last one. */
	next: string | null;
	tickets: StoredTicket[];
}

/** The newest matches after the cursor: one more than a page, if there are. */
async function newest(
	db: Db,
	filter: Filter<StoredTicket>,
	after: TicketCursor | null
): Promise<StoredTicket[]> {
	const read = (more: Filter<StoredTicket>) =>
		db
			.collection<StoredTicket>(TICKETS)
			.find({ ...filter, ...more })
			.sort({ updatedAt: -1, _id: -1 })
			.limit(LIST_MAX + 1)
			.toArray();
	if (!after) {
		return await read({});
	}
	// Tickets changed at the same moment go by their number.
	const [same, older] = await Promise.all([
		read({ _id: { $lt: after.number }, updatedAt: after.at }),
		read({ updatedAt: { $lt: after.at } }),
	]);
	return [...same, ...older];
}

function pageOf(found: readonly StoredTicket[]): TicketPage {
	const tickets = found.slice(0, LIST_MAX);
	const last = tickets.at(-1);
	return {
		next:
			last && found.length > LIST_MAX
				? `${last.updatedAt.getTime()}-${last._id}`
				: null,
		tickets,
	};
}

/** A player's tickets, newest change first. */
export async function listOwnTickets(
	db: Db,
	owner: TicketOwner,
	{
		after = null,
		only = {},
	}: { after?: TicketCursor | null; only?: Filter<StoredTicket> } = {}
): Promise<TicketPage> {
	const theirs: Filter<StoredTicket>[] = [];
	if (owner.steamId) {
		theirs.push({ steamId: owner.steamId });
	}
	if (owner.discordUserId) {
		theirs.push({ discordUserId: owner.discordUserId });
	}
	if (owner.userIds?.length) {
		theirs.push({ userId: { $in: owner.userIds.map(String) } });
	}
	const lists = await Promise.all(
		theirs.map((own) => newest(db, { ...only, ...own }, after))
	);
	const byNumber = new Map(lists.flat().map((ticket) => [ticket._id, ticket]));
	return pageOf(
		[...byNumber.values()].sort(
			(a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || b._id - a._id
		)
	);
}

export interface StaffQuery {
	after?: TicketCursor | null;
	/** A ticket number or a report id, which find their ticket whatever the
	 * other filters say; or a Steam or Discord id, within them. */
	q?: string;
	source?: TicketSource;
	/** "active" is every ticket that is not closed; "guided" the open ones the
	 * guide answered, which "open" leaves out. */
	status: TicketStatus | "active" | "all" | "guided";
}

/** Open tickets that wait for a person, and the ones the guide answered. */
const WAITING: Filter<StoredTicket> = {
	assistant: { $ne: true },
	status: "open",
};
const GUIDED: Filter<StoredTicket> = { assistant: true, status: "open" };

function statusFilter(status: StaffQuery["status"]): Filter<StoredTicket> {
	switch (status) {
		case "active":
			return { status: { $in: ["open", "answered"] } };
		case "all":
			return {};
		case "guided":
			return GUIDED;
		case "open":
			return WAITING;
		default:
			return { status };
	}
}

/** The control room's list, newest change first. */
export async function listTickets(
	db: Db,
	query: StaffQuery
): Promise<TicketPage & { counts: TicketCounts }> {
	let filter: Filter<StoredTicket> = { ...statusFilter(query.status) };
	if (query.source) {
		filter.source = query.source;
	}
	let after = query.after ?? null;
	const q = query.q?.trim().replace(/^#/, "") ?? "";
	if (/^\d{4,9}$/.test(q)) {
		filter = { _id: Number(q) };
		// One ticket at most: there is no second page.
		after = null;
	} else if (/^76561(?:19|20)\d{10}$/.test(q)) {
		filter.steamId = q;
	} else if (/^R-[2-9A-Z]{8}$/i.test(q)) {
		filter = { reportId: q.toUpperCase() };
		after = null;
	} else if (/^\d{17,20}$/.test(q)) {
		filter.discordUserId = q;
	} else if (q) {
		// Not a number or an id: nothing matches, rather than everything.
		filter._id = -1;
		after = null;
	}
	const collection = db.collection<StoredTicket>(TICKETS);
	const [found, open, guided, answered, closed] = await Promise.all([
		newest(db, filter, after),
		collection.countDocuments(WAITING),
		collection.countDocuments(GUIDED),
		collection.countDocuments({ status: "answered" }),
		collection.countDocuments({ status: "closed" }),
	]);
	return { ...pageOf(found), counts: { answered, closed, guided, open } };
}
