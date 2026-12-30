// The filters of the Mann Co. Store's shelves: the class, the order and the
// page. The address holds them, so a refresh, Back and a link show the same
// shelf; without any in the address the last class and order used in this
// browser come back. No markup.

import { HAT_CLASSES, type HatFilter } from "./locker-view-items";
import { STORE_SORTS, type StoreSort } from "./store-goods";

export interface ShelfFilters {
	classId: HatFilter;
	/** Counted from 0; the address counts from 1. */
	page: number;
	sort: StoreSort;
}

const KEYS = ["class", "sort", "page"] as const;

function filtersIn(params: URLSearchParams): ShelfFilters {
	const classId = params.get("class");
	const sort = params.get("sort");
	const page = Number(params.get("page") ?? 1);
	return {
		classId: HAT_CLASSES.find((known) => known === classId) ?? "all",
		page: Number.isSafeInteger(page) && page > 1 ? page - 1 : 0,
		sort: STORE_SORTS.find((known) => known.id === sort)?.id ?? "new",
	};
}

/** The filters to open with: a link's own win over the kept ones. */
export function openingShelf(
	search: string,
	kept: string | null
): ShelfFilters {
	const params = new URLSearchParams(search);
	const isLinked = KEYS.some((key) => params.has(key));
	return filtersIn(isLinked ? params : new URLSearchParams(kept ?? ""));
}

/** The address's search with these filters in it, and the rest as it was. */
export function shelfSearch(search: string, filters: ShelfFilters): string {
	const params = new URLSearchParams(search);
	for (const key of KEYS) {
		params.delete(key);
	}
	if (filters.classId !== "all") {
		params.set("class", filters.classId);
	}
	if (filters.sort !== "new") {
		params.set("sort", filters.sort);
	}
	if (filters.page > 0) {
		params.set("page", String(filters.page + 1));
	}
	const query = params.toString();
	return query ? `?${query}` : "";
}

/** The search for another shelf, which opens on its first page. */
export function firstPageSearch(search: string): string {
	const params = new URLSearchParams(search);
	return params.has("page")
		? shelfSearch(search, { ...filtersIn(params), page: 0 })
		: search;
}
