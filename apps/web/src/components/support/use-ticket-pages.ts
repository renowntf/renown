"use client";

// A ticket list that stays current and opens a page more when asked
// (ticket-pages.ts). `readPage` is the same function for as long as it asks
// for the same list, as in useLiveRead.

import { useCallback, useMemo } from "react";

import { type ReadPage, type TicketsPage, ticketPager } from "./ticket-pages";
import { type LiveRead, useLiveRead } from "./use-live-read";

export function useTicketPages<P extends TicketsPage>(
	readPage: ReadPage<P>,
	topic: "support:me" | "tickets"
): LiveRead<P> & { showMore: () => Promise<void> } {
	const pager = useMemo(() => ticketPager(readPage), [readPage]);
	const { data, error, reload } = useLiveRead(pager.read, topic);
	const showMore = useCallback(async () => {
		pager.more();
		await reload();
	}, [pager, reload]);
	return { data, error, reload, showMore };
}
