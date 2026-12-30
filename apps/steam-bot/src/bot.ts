import { API_DOWN, type Notice, type TicketApi } from "./api";
import { converse, type Draft, KEPT, KEPT_MS, type Outcome } from "./parse";

// The Steam bot's behaviour, apart from Steam itself: main.ts connects it to
// steam-user through the SteamClient shape below, and the tests to a fake.
//
// A player adds the bot as a friend (it accepts every request) and messages
// it. A report opens a ticket for the SteamID64 that sent it, so it shows on
// that player's Renown account; staff answers come back in the same chat.

export interface SteamClient {
	/** Accepts a friend request (or sends one). */
	addFriend(steamId: string): void;
	/** Signed in with the friend list here: only then isFriend is an answer. */
	friendsKnown(): boolean;
	isFriend(steamId: string): boolean;
	send(steamId: string, text: string): Promise<void>;
	/** What the bot wrote in this chat since then, as Steam keeps it. */
	sentSince(steamId: string, since: Date): Promise<string[]>;
}

/** Steam's chat takes longer lines, but answers stay readable. */
export const CHAT_MAX = 1800;
const MAX_DRAFTS = 5000;
const MAX_SENDS = 5000;
/** How far Steam's clock and the API's may be apart. */
const CLOCK_SLACK_MS = 60_000;
const SPACES = /\s+/g;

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

interface Answer {
	/** Runs once the player has the answer. */
	done?: () => void;
	text: string;
}

function plain(text: string): string {
	return text.replace(SPACES, " ").trim();
}

function noticeText(notice: Notice): string {
	const link = notice.link ? `\n\n${notice.link}` : "";
	return `${notice.text.slice(0, CHAT_MAX - link.length)}${link}`;
}

export class SteamBot {
	readonly #deps: BotDeps;
	readonly #drafts = new Map<string, Draft>();
	readonly #names = new Map<string, string>();
	/** The id of each report and reply that is not over yet, by its words: the
	 * same words sent again go out with the same id. */
	readonly #sends = new Map<string, { at: number; id: string }>();
	/** Answers sent that the API was not told of yet. */
	readonly #untold = new Set<string>();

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
		await this.#deps.client.send(steamId, answer.text.slice(0, CHAT_MAX));
		answer.done?.();
	}

	async #answer(steamId: string, outcome: Outcome): Promise<Answer> {
		const { api } = this.#deps;
		switch (outcome.kind) {
			case "say":
				this.#setDraft(steamId, outcome.draft);
				return { text: outcome.text };
			case "open": {
				const { place, text } = outcome;
				const at = this.#deps.now();
				this.#setDraft(steamId, { at, place, step: "send", text });
				const key = `report ${steamId} ${text}`;
				const opened = await api.openTicket(
					this.#sendId(key),
					steamId,
					text,
					place,
					this.#names.get(steamId) ?? null
				);
				if (!opened.ok) {
					return { text: `${opened.error}\n${KEPT}` };
				}
				return {
					done: () => {
						this.#sends.delete(key);
						const draft = this.#drafts.get(steamId);
						if (draft?.step === "send" && draft.text === text) {
							this.#drafts.delete(steamId);
						}
					},
					text: openedLine(opened.number, opened, opened.url),
				};
			}
			case "tickets": {
				const tickets = await api.tickets(steamId);
				if (!tickets) {
					return { text: API_DOWN };
				}
				if (tickets.length === 0) {
					return { text: "You have no tickets. Send \"report\" to open one." };
				}
				return {
					text: [
						"Your tickets:",
						...tickets.map(
							(ticket) => `#${ticket.number} ${ticket.status}: ${ticket.subject}`
						),
					].join("\n"),
				};
			}
			case "reply": {
				const { number, text } = outcome;
				const key = `reply ${steamId} ${number} ${text}`;
				const problem = await api.reply(this.#sendId(key), steamId, number, text);
				if (problem) {
					return { text: problem };
				}
				return {
					done: () => this.#sends.delete(key),
					text: `Added to ticket #${number}. Staff will see it.`,
				};
			}
			default:
				return { text: "" };
		}
	}

	#sendId(key: string): string {
		const now = this.#deps.now();
		const known = this.#sends.get(key);
		if (known && now - known.at < KEPT_MS) {
			known.at = now;
			return known.id;
		}
		if (this.#sends.size >= MAX_SENDS) {
			this.#sends.clear();
		}
		const id = crypto.randomUUID();
		this.#sends.set(key, { at: now, id });
		return id;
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

	/**
	 * Whether an answer went out before: the API hands it out again when it was
	 * never told. A bot that restarted since finds it in the chat itself.
	 */
	async #wasSent(notice: Notice): Promise<boolean> {
		if (this.#untold.has(notice.id)) {
			return true;
		}
		const at = Date.parse(notice.at ?? "");
		if (notice.again !== true || Number.isNaN(at)) {
			return false;
		}
		const lines = await this.#deps.client.sentSince(
			notice.to,
			new Date(at - CLOCK_SLACK_MS)
		);
		const text = plain(noticeText(notice));
		return lines.some((line) => plain(line) === text);
	}

	/**
	 * Sends staff answers waiting in the outbox. Answers how many went out.
	 * Without the friend list nobody can be told apart from a player who
	 * removed the bot, so the round waits, or stops where it is: the lease of
	 * the rest runs out and they come back.
	 */
	async deliverOutbox(): Promise<number> {
		const { api, client } = this.#deps;
		if (!client.friendsKnown()) {
			return 0;
		}
		const notices = await api.pullOutbox();
		const delivered: string[] = [];
		const failed: string[] = [];
		for (const notice of notices) {
			if (!client.friendsKnown()) {
				break;
			}
			if (!client.isFriend(notice.to)) {
				// The player removed the bot: the answer stays on their account.
				failed.push(notice.id);
				continue;
			}
			try {
				if (!(await this.#wasSent(notice))) {
					await client.send(notice.to, noticeText(notice));
					this.#untold.add(notice.id);
				}
				delivered.push(notice.id);
			} catch {
				// Not acknowledged: the lease runs out and it comes back.
			}
		}
		if (delivered.length || failed.length) {
			await api.ackOutbox(delivered, failed);
			for (const id of delivered) {
				this.#untold.delete(id);
			}
		}
		if (failed.length) {
			this.#deps.log(
				`steam bot: ${failed.length} answers not sent (no longer friends)`
			);
		}
		return delivered.length;
	}
}
