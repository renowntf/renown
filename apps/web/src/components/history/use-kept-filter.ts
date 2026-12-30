"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import {
	filterText,
	type HistoryPlace,
	historyHref,
	isPlainPlace,
	keptFilter,
} from "./history-address";

/**
 * Keeps the filter of a history page in this browser and puts it back when
 * the page opens without one. An address with a filter or a page wins, and
 * a link somebody sent does not change what is kept.
 */
export function useKeptFilter(
	key: string,
	base: string,
	place: HistoryPlace
): void {
	const router = useRouter();
	const opened = useRef(false);
	const text = filterText(place);
	const plain = isPlainPlace(place);
	useEffect(() => {
		try {
			if (opened.current) {
				window.localStorage.setItem(key, text);
				return;
			}
			opened.current = true;
			const kept = keptFilter(window.localStorage.getItem(key));
			if (plain && (kept.kind || kept.way)) {
				router.replace(
					historyHref(base, { ...kept, before: null }) as Route,
					{ scroll: false }
				);
			}
		} catch {
			// A private window may refuse storage; the address still works.
		}
	}, [base, key, plain, router, text]);
}
