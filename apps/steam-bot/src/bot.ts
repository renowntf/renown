import type { TicketApi } from "./api";
import { converse, type Draft, type Outcome } from "./parse";

// The Steam bot's behaviour, apart from Steam itself: main.ts connects it to
// steam-user through the SteamClient shape below, and the tests to a fake.
//
// A player adds the bot as a friend (it accepts every request) and messages
// it. A report opens a ticket for the SteamID64 that sent it, so it shows on
// that player's Renown account; staff answers come back in the same chat.

export interface SteamClient {
	/** Accepts a friend request (or sends one). */
	addFriend(steamId: string): void;
	isFriend(steamId: string): boolean;
	send(steamId: string, text: string): Promise<void>;
}

/** Steam's chat takes longer lines, but answers stay readable. */
export const CHAT_MAX = 1800;
const MAX_DRAFTS = 5000;

export interface BotDeps {
	api: TicketApi;
	client: SteamClient;
	log: (line: string) => void;
	now: () => number;
}

export function openedLine(
	number: number,
	where: { map: string | null; server: string | null; placeFrom: string | null },
	url: string
): string {
	const place = [where.server, where.map].filter(Boolean).join(" on ");
	const from =
		where.placeFrom === "live" || where.placeFrom === "session"
			? " (your last match)"
			: "";
	return [
		`Ticket #${number} is open. Staff will answer here in this chat.`,
		place ? `Where: ${place}${from}` : null,
		url ? `See it on your account: ${url}` : null,
		`Add to it any time: reply ${number} <text>`,
	]
		.filter(Boolean)
		.join("\n");
}

export class SteamBot {
	readonly #deps: BotDeps;
	readonly #drafts = new Map<string, Draft>();
	readonly #names = new Map<string, string>();

	constructor(deps: BotDeps) {
		this.#deps = deps;
	}

	onFriendRequest(steamId: string): void {
		this.#deps.client.addFriend(steamId);
	}

	/** A message from a friend: answers it in the same chat. */
	async onMessage(steamId: string, text: string, name?: string): Promise<void> {
		if (name) {
			this.#names.set(steamId, name);
		}
		const draft = this.#drafts.get(steamId) ?? null;
		const outcome = converse(draft, text, this.#deps.now());
		const answer = await this.#answer(steamId, outcome);
		await this.#deps.client.send(steamId, answer.slice(0, CHAT_MAX));
	}

	async #answer(steamId: string, outcome: Outcome): Promise<string> {
		const { api } = this.#deps;
		switch (outcome.kind) {
			case "say":
				this.#setDraft(steamId, outcome.draft);
				return outcome.text;
			case "open": {
				this.#drafts.delete(steamId);
				const opened = await api.openTicket(
					steamId,
					outcome.text,
					outcome.place,
					this.#names.get(steamId) ?? null
				);
				return opened.ok
					? openedLine(opened.number, opened, opened.url)
					: opened.error;
			}
			case "tickets": {
				const tickets = await api.tickets(steamId);
				if (!tickets) {
					return "Renown support is not reachable right now. Try again in a few minutes.";
				}
				if (tickets.length === 0) {
					return "You have no tickets. Send \"report\" to open one.";
				}
				return [
					"Your tickets:",
					...tickets.map(
						(ticket) => `#${ticket.number} ${ticket.status}: ${ticket.subject}`
					),
				].join("\n");
			}
			case "reply": {
				const problem = await api.reply(steamId, outcome.number, outcome.text);
				return problem ?? `Added to ticket #${outcome.number}. Staff will see it.`;
			}
			default:
				return "";
		}
	}

	#setDraft(steamId: string, draft: Draft | null): void {
		this.#drafts.delete(steamId);
		if (!draft) {
			return;
		}
		if (this.#drafts.size >= MAX_DRAFTS) {
			this.#drafts.clear();
		}
		this.#drafts.set(steamId, draft);
	}

	/** Sends staff answers waiting in the outbox. Answers how many went out. */
	async deliverOutbox(): Promise<number> {
		const { api, client } = this.#deps;
		const notices = await api.pullOutbox();
		const delivered: string[] = [];
		const failed: string[] = [];
		for (const notice of notices) {
			if (!client.isFriend(notice.to)) {
				// The player removed the bot: the answer stays on their account.
				failed.push(notice.id);
				continue;
			}
			const link = notice.link ? `\n\n${notice.link}` : "";
			try {
				await client.send(
					notice.to,
					`${notice.text.slice(0, CHAT_MAX - link.length)}${link}`
				);
				delivered.push(notice.id);
			} catch {
				// Not acknowledged: the lease runs out and it comes back.
			}
		}
		if (delivered.length || failed.length) {
			await api.ackOutbox(delivered, failed);
		}
		if (failed.length) {
			this.#deps.log(
				`steam bot: ${failed.length} answers not sent (no longer friends)`
			);
		}
		return delivered.length;
	}
}
