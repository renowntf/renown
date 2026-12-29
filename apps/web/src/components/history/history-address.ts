// The address of an account history: what it filters by and where it stands
// in time. The filter and the page live in the address, so Back, Forward
// and a shared link show the same lines.

import {
	type HistoryFilter,
	historyKind,
	historyWay,
} from "@renown/game-data";

export interface HistoryPlace extends HistoryFilter {
	/** The `next` of the page before; null is the newest page. */
	before: string | null;
}

interface Params {
	get(name: string): string | null;
}

export function historyPlace(params: Params): HistoryPlace {
	return {
		before: params.get("before") || null,
		kind: historyKind(params.get("kind")),
		way: historyWay(params.get("way")),
	};
}

/** `base` with the place in its query; a query of its own stays in front. */
export function historyHref(
	base: string,
	{ before, kind, way }: HistoryPlace
): string {
	const [path = base, own] = base.split("?");
	const params = new URLSearchParams(own);
	for (const [name, value] of Object.entries({ kind, way, before })) {
		if (value) {
			params.set(name, value);
		}
	}
	const query = params.toString();
	return query ? `${path}?${query}` : path;
}

/** Whether the address picks a place itself: then nothing is restored. */
export function isPlainPlace({ before, kind, way }: HistoryPlace): boolean {
	return !(before || kind || way);
}

/** The filter as this browser keeps it. */
export function filterText({ kind, way }: HistoryFilter): string {
	return `${kind ?? ""}.${way ?? ""}`;
}

/** The kept filter; everything for text that is not one. */
export function keptFilter(text: string | null): HistoryFilter {
	const [kind, way] = text?.split(".") ?? [];
	return { kind: historyKind(kind), way: historyWay(way) };
}
