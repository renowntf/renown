"use client";

// The board tabs that are open now (Records): each is a board page, shown
// only while one of its boards has rows (game-data board-kinds.ts).

import { usePageOpen } from "../records-gate-store";
import { type PortalTab, RECORDS_TABS } from "./tabs";

export function useBoardTabs(): PortalTab[] {
	const records = usePageOpen("records");
	return RECORDS_TABS.filter(() => records);
}
