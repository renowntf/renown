// What the Trace section searches for, and how it asks the API.

import type { TraceKind } from "./admin-trace-rows";

export type TraceLevelPick = "any" | "error" | "warn";
export type TraceDays = "1" | "7" | "30";

export interface TraceSearch {
	days: TraceDays;
	kinds: TraceKind[];
	level: TraceLevelPick;
	q: string;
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
