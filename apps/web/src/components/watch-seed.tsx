"use client";

// The public matches as the server read them for the live page
// (lib/watch-seed-server.ts). useWatchList starts from them until its own
// first ask ends, so the list is in the page's first HTML with the photo of
// its first match, the page's largest paint: before, a phone waited for all
// of the site's code and then for the API before it even asked for that
// photo. Null: the server has no answer, and the list waits for the
// browser's own.

import type { WatchListAnswer } from "@renown/game-data";
import { createContext, type ReactNode } from "react";

export const WatchSeed = createContext<WatchListAnswer | null>(null);

export function WatchSeedProvider({
	children,
	list,
}: {
	children: ReactNode;
	list: WatchListAnswer | null;
}) {
	return <WatchSeed.Provider value={list}>{children}</WatchSeed.Provider>;
}
