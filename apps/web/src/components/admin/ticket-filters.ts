// The filters of the control room's tickets: which status, where they came
// from and the search. The address holds them, so a link shows the same
// list; without any in the address the last ones used in this browser come
// back. No markup.

import {
	TICKET_SOURCES,
	TICKET_STATUSES,
	type TicketSource,
	type TicketStatus,
} from "@renown/game-data";

/** "active" is every ticket that is not closed. "open" waits for a person;
 * "guided" is open too, and the guide answered it. */
export type StatusFilter = TicketStatus | "active" | "all" | "guided";
export type SourceFilter = TicketSource | "any";

export interface TicketFilters {
	/** A ticket number, a report number, a Steam ID or a Discord account. */
	q: string;
	source: SourceFilter;
	status: StatusFilter;
}

export const NO_FILTERS: TicketFilters = {
	q: "",
	source: "any",
	status: "active",
};

const STORE_KEY = "rn-admin-tickets";
const STATUS_FILTERS: readonly StatusFilter[] = [
	...TICKET_STATUSES,
	"all",
	"guided",
];
/** The API reads this much of a search. */
export const TICKET_SEARCH_MAX = 64;

function filtersIn(params: URLSearchParams): TicketFilters {
	const status = params.get("status");
	const source = params.get("source");
	return {
		q: (params.get("q") ?? "").trim().slice(0, TICKET_SEARCH_MAX),
		source: TICKET_SOURCES.find((known) => known === source) ?? "any",
		status: STATUS_FILTERS.find((known) => known === status) ?? "active",
	};
}

/** The filters as `?status=closed&q=12`, or "" when none is set. */
export function filterQuery(filters: TicketFilters): string {
	const params = new URLSearchParams();
	if (filters.status !== NO_FILTERS.status) {
		params.set("status", filters.status);
	}
	if (filters.source !== "any") {
		params.set("source", filters.source);
	}
	if (filters.q.trim()) {
		params.set("q", filters.q.trim());
	}
	const query = params.toString();
	return query ? `?${query}` : "";
}

/** The same search over every ticket; null when it already is, or when
 * nothing is searched. */
export function searchedEverywhere(
	filters: TicketFilters
): TicketFilters | null {
	const isNarrow = filters.source !== "any" || filters.status !== "all";
	return filters.q.trim() && isNarrow
		? { ...filters, source: "any", status: "all" }
		: null;
}

/** The filters to open with: a link's own win over the saved ones. */
export function openingFilters(
	search: string,
	saved: string | null
): TicketFilters {
	const params = new URLSearchParams(search);
	const isLinked = ["status", "source", "q"].some((key) => params.has(key));
	return filtersIn(isLinked ? params : new URLSearchParams(saved ?? ""));
}

export function savedFilters(): string | null {
	try {
		return window.localStorage.getItem(STORE_KEY);
	} catch {
		return null;
	}
}

export function saveFilters(filters: TicketFilters): void {
	try {
		window.localStorage.setItem(STORE_KEY, filterQuery(filters));
	} catch {
		// Storage refused: the address still holds them.
	}
}
