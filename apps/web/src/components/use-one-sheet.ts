"use client";

// One sheet for one thing of a list: an item of the Store, a robot's file, a
// weapon's finishes. On a phone a sheet takes a moment to slide away, and the
// list under it can be pressed again before it is gone. Each opening is a
// sheet of its own (its `key`), and it can close only itself, so the end of
// the old one's way out no longer takes the new one with it (#431).

import { useState } from "react";

export interface OneSheet<T> {
	/** Closes this sheet, and never one that was opened after it. */
	close: () => void;
	/** For React's `key`: a new sheet for each opening. */
	key: number;
	/** What it was opened for. */
	of: T;
}

type SetSheet<T> = (
	next: (now: OneSheet<T> | null) => OneSheet<T> | null
) => void;

/** `open` for a thing, `turn` to another one in the same sheet, and `shut`
 * for whatever is open. */
export function sheetActs<T>(set: SetSheet<T>) {
	let made = 0;
	return {
		open(of: T) {
			made += 1;
			const key = made;
			set(() => ({
				close: () => set((now) => (now?.key === key ? null : now)),
				key,
				of,
			}));
		},
		shut: () => set(() => null),
		turn: (of: T) => set((now) => (now ? { ...now, of } : null)),
	};
}

export function useOneSheet<T>() {
	const [sheet, setSheet] = useState<OneSheet<T> | null>(null);
	const [acts] = useState(() => sheetActs<T>(setSheet));
	return { ...acts, sheet };
}
