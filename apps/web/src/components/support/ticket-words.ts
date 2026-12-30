// How a support ticket's state and source read, for its player and for
// staff. No markup.

import type {
	PlayerTicket,
	TicketAuthor,
	TicketSource,
	TicketStatus,
} from "@renown/game-data";

/** What each side is called in a player's thread. */
export const PLAYER_NAMES: Readonly<Record<TicketAuthor, string>> = {
	assistant: "Renown guide",
	player: "You",
	staff: "Renown staff",
};

/** For the player. No word here says that somebody is online. */
const PLAYER_STATUS: Readonly<Record<TicketStatus, string>> = {
	answered: "Staff answered",
	closed: "Closed",
	open: "Waiting for staff",
};

export const STAFF_STATUS: Readonly<Record<TicketStatus, string>> = {
	answered: "Answered",
	closed: "Closed",
	open: "Waits for an answer",
};

/** An open ticket the guide answered last, as staff read it. */
export const STAFF_GUIDED = "Guide answered";

type Standing = Pick<PlayerTicket, "assistant" | "status">;

/** An open ticket the guide answered last: nobody asked for a person. */
const isGuided = ({ assistant, status }: Standing) =>
	assistant && status === "open";

export const playerStatus = (ticket: Standing): string =>
	isGuided(ticket) ? "The guide answered" : PLAYER_STATUS[ticket.status];

export const staffStatus = (ticket: Standing): string =>
	isGuided(ticket) ? STAFF_GUIDED : STAFF_STATUS[ticket.status];

export const TICKET_SOURCE: Readonly<Record<TicketSource, string>> = {
	discord: "Discord",
	game: "Game",
	site: "Site",
	steam: "Steam",
};
