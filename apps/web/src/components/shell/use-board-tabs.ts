"use client";

// The Stats and Records tabs that are open now: each is a board page, shown
// only while one of its boards has rows (game-data board-kinds.ts).

import { usePageOpen } from "../records-gate-store";
import { type PortalTab, RECORDS_TABS } from "./tabs";

export function useBoardTabs(): PortalTab[] {
	const stats = usePageOpen("stats");
	const records = usePageOpen("records");
	return RECORDS_TABS.filter((tab) => (tab === "stats" ? stats : records));
}
