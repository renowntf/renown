import type { Place } from "./parse";

// The Renown API calls the Steam bot makes, with the bot service token
// (apps/server/src/routes/tickets-bot.ts). Every call answers a plain value
// or an error line for the player; the token never appears in either.

export interface ApiDeps {
	apiToken: string;
	apiUrl: string;
	fetch: (url: string, init: RequestInit) => Promise<Response>;
}

export type Opened =
	| {
			ok: true;
			map: string | null;
			number: number;
			placeFrom: string | null;
			server: string | null;
			url: string;
	  }
	| { ok: false; error: string };

export interface TicketLine {
	number: number;
	status: string;
	subject: string;
}

export interface Notice {
	/** Handed out before without an answer; an older API leaves it out. */
	again?: boolean;
	/** When staff wrote it (ISO). */
	at?: string;
	id: string;
	link: string;
	text: string;
	ticket: number;
	to: string;
}

export const API_DOWN = "Renown support is not reachable right now. Try again in a few minutes.";
export const TOO_MANY = "You have sent a lot just now. Try again in a few minutes.";
export const NO_TICKET = "You have no ticket with that number.";

export class TicketApi {
	readonly #deps: ApiDeps;

	constructor(deps: ApiDeps) {
		this.#deps = deps;
	}

	#call(path: string, init: { body?: unknown; method?: string } = {}) {
		return this.#deps.fetch(`${this.#deps.apiUrl}${path}`, {
			body: init.body === undefined ? undefined : JSON.stringify(init.body),
			headers: {
				Authorization: `Bearer ${this.#deps.apiToken}`,
				...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
			},
			method: init.method ?? "GET",
			signal: AbortSignal.timeout(15_000),
		});
	}

	/** `id` is one report's own: sent again with it, it is the same ticket. */
	async openTicket(
		id: string,
		steamId: string,
		text: string,
		place: Place,
		name: string | null
	): Promise<Opened> {
		try {
			const response = await this.#call("/api/renown/bot/tickets", {
				body: {
					id,
					steamId,
					text,
					...(place.server ? { server: place.server } : {}),
					...(place.map ? { map: place.map } : {}),
					...(name ? { name: name.slice(0, 64) } : {}),
				},
				method: "POST",
			});
			if (response.status === 429) {
				return { error: TOO_MANY, ok: false };
			}
			if (!response.ok) {
				return { error: API_DOWN, ok: false };
			}
			const answer = (await response.json()) as Record<string, unknown>;
			if (typeof answer.number !== "number") {
				return { error: API_DOWN, ok: false };
			}
			const field = (key: string) =>
				typeof answer[key] === "string" ? (answer[key] as string) : null;
			return {
				map: field("map"),
				number: answer.number,
				ok: true,
				placeFrom: field("placeFrom"),
				server: field("server"),
				url: field("url") ?? "",
			};
		} catch {
			return { error: API_DOWN, ok: false };
		}
	}

	async tickets(steamId: string): Promise<TicketLine[] | null> {
		try {
			const response = await this.#call(
				`/api/renown/bot/tickets?steamId=${encodeURIComponent(steamId)}`
			);
			if (!response.ok) {
				return null;
			}
			const { tickets } = (await response.json()) as { tickets?: unknown };
			return Array.isArray(tickets)
				? tickets.filter(
						(line): line is TicketLine =>
							typeof line?.number === "number" &&
							typeof line?.status === "string" &&
							typeof line?.subject === "string"
					)
				: null;
		} catch {
			return null;
		}
	}

	/** Adds to a ticket, once for each `id`: null when sent, or the line to tell
	 * the player. */
	async reply(
		id: string,
		steamId: string,
		number: number,
		text: string
	): Promise<string | null> {
		try {
			const response = await this.#call(`/api/renown/bot/tickets/${number}/messages`, {
				body: { id, steamId, text },
				method: "POST",
			});
			if (response.ok) {
				return null;
			}
			if (response.status === 404) {
				return NO_TICKET;
			}
			return response.status === 429 ? TOO_MANY : API_DOWN;
		} catch {
			return API_DOWN;
		}
	}

	async pullOutbox(): Promise<Notice[]> {
		const response = await this.#call("/api/renown/bot/outbox?for=steam");
		if (!response.ok) {
			throw new Error(`outbox answered ${response.status}`);
		}
		const { notices } = (await response.json()) as { notices?: unknown };
		return Array.isArray(notices)
			? notices.filter(
					(notice): notice is Notice =>
						typeof notice?.id === "string" &&
						typeof notice?.text === "string" &&
						typeof notice?.link === "string" &&
						typeof notice?.ticket === "number" &&
						typeof notice?.to === "string"
				)
			: [];
	}

	async ackOutbox(delivered: string[], failed: string[]): Promise<void> {
		const response = await this.#call("/api/renown/bot/outbox/ack?for=steam", {
			body: { delivered, failed },
			method: "POST",
		});
		if (!response.ok) {
			throw new Error(`ack answered ${response.status}`);
		}
	}
}
