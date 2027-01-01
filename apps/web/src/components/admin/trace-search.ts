// What the Trace section searches for, and how it asks the API.

import type { StaffTicket } from "@renown/game-data";

import type { TraceKind } from "./admin-trace-rows";

export type TraceLevelPick = "any" | "error" | "warn";
export type TraceDays = "1" | "7" | "30";

export interface TraceSearch {
	days: TraceDays;
	kinds: TraceKind[];
	level: TraceLevelPick;
	q: string;
}

const DAY_MS = 86_400_000;

/**
 * Where a ticket's Trace link leads: its report or error first, as each brings
 * its match too. The page looks back 7 days by itself, and the trace is kept
 * for 30. Null: the ticket has nothing to trace.
 */
export function ticketTrace(
	ticket: Pick<StaffTicket, "createdAt" | "errorId" | "matchId" | "reportId">,
	now: number
): { href: string; id: string } | null {
	const id = ticket.reportId ?? ticket.errorId ?? ticket.matchId;
	if (!id) {
		return null;
	}
	const params = new URLSearchParams({ q: id });
	// A day less than 7: the match began before the ticket.
	if (now - Date.parse(ticket.createdAt) > 6 * DAY_MS) {
		params.set("td", "30");
	}
	return { href: `/admin/moderation/trace?${params}`, id };
}

/** The levels each choice takes; the API filters, as it sends only so many. */
const LEVELS_OF: Readonly<Record<TraceLevelPick, string | null>> = {
	any: null,
	error: "error",
	warn: "warn,error",
};

/** The search as GET /api/renown/admin/trace takes it. */
export function traceParams(search: TraceSearch): URLSearchParams {
	const params = new URLSearchParams();
	const q = search.q.trim();
	if (q) {
		params.set("q", q);
	}
	if (search.kinds.length) {
		params.set("kind", search.kinds.join(","));
	}
	const levels = LEVELS_OF[search.level];
	if (levels) {
		params.set("level", levels);
	}
	params.set("days", search.days);
	return params;
}
