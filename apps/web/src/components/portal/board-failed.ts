// What a Stats board says when its request did not come back. Every board
// the site offers has its route on the API, so this is a failed request and
// never a board that is "not open" (R-13, audit of 7 Dec 2026).

export const BOARD_FAILED = {
	line: "The leaderboards did not answer. Try again in a minute.",
	title: "This board did not load",
} as const;
