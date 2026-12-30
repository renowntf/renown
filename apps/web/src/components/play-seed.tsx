"use client";

// The play gate and the live servers as the server read them for this page
// (app/page.tsx and the other lobby pages, lib/play-seed-server.ts), so the
// first HTML already has the order sheet at its final size: before, each
// answer made the sheet taller or shorter and moved the squad over it (a
// layout shift, #319). useEnlistment and the order sheet start from them
// until the browser's own answer is in. Null: the server has no answer.

import { createContext, type ReactNode } from "react";

import type { PlaySeed as Seed } from "./parse-play-seed";

export const PlaySeed = createContext<Seed | null>(null);

export function PlaySeedProvider({
	children,
	seed,
}: {
	children: ReactNode;
	seed: Seed | null;
}) {
	return <PlaySeed.Provider value={seed}>{children}</PlaySeed.Provider>;
}
