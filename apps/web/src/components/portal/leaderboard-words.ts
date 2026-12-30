// The words in place of a leaderboard's rows. No markup.

import type { LeaderboardEntry } from "@renown/game-data";

/** How the boards on screen stand. Everyone's come with the page; a region's
 *  are asked for (use-region-leaderboards.ts). */
export type BoardsStatus = "failed" | "loading" | "ready";

export interface BoardWords {
	detail?: string;
	title: string;
}

const NO_ROWS: Readonly<Record<BoardsStatus, BoardWords>> = {
	failed: {
		detail: "Try again in a moment.",
		title: "The boards did not load",
	},
	loading: { title: "The boards are loading" },
	ready: {
		detail: "The search looks through the top 50 of each board.",
		title: "Not in the top 50",
	},
};

/** What to say when a search finds no row, or when the open board did not
 *  load. Null while there is nothing to say. */
export function noRowsWords({
	board,
	found,
	search,
	status,
}: {
	/** The open board; undefined with no answer for it. */
	board: readonly LeaderboardEntry[] | undefined;
	/** The rows the search found. */
	found: number;
	search: string;
	status: BoardsStatus;
}): BoardWords | null {
	const silent = search ? found > 0 : board || status !== "failed";
	return silent ? null : NO_ROWS[status];
}
