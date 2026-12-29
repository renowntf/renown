// How a support ticket's state and source read, for its player and for
// staff. No markup.

import type { TicketSource, TicketStatus } from "@renown/game-data";

/** What each side is called in a player's thread. */
export const PLAYER_NAMES = { player: "You", staff: "Renown staff" } as const;

/** For the player. No word here says that somebody is online. */
export const PLAYER_STATUS: Readonly<Record<TicketStatus, string>> = {
	answered: "Staff answered",
	closed: "Closed",
	open: "Waiting for staff",
};

export const STAFF_STATUS: Readonly<Record<TicketStatus, string>> = {
	answered: "Answered",
	closed: "Closed",
	open: "Waits for an answer",
};

export const TICKET_SOURCE: Readonly<Record<TicketSource, string>> = {
	discord: "Discord",
	game: "Game",
	site: "Site",
	steam: "Steam",
};
