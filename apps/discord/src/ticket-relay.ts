// Staff answers to /report tickets, sent as DMs from the bot. The API keeps
// them in an outbox (apps/server/src/tickets/ticket-outbox.ts) because the
// interaction that opened a ticket can only be answered for 15 minutes; this
// loop in the presence service pulls the outbox with the bot service token,
// DMs each player, and tells the API which went out and which never can (a
// player who left every shared server or closed their DMs). An answer the API
// hands out again may have gone out already, so the relay looks for it in the
// DMs first and sends it only when it is not there.
//
// It runs only when RENOWN_API_URL and RENOWN_BOT_API_TOKEN are both set.
// Neither token is ever logged. This file imports nothing, so the presence
// image's bundle stays these few source files.

const DISCORD_API = "https://discord.com/api/v10";
const GOLD = 0xe7_b5_3b;
export const RELAY_EVERY_MS = 30_000;
// A call that never answers would hold up every later round.
const CALL_TIMEOUT_MS = 15_000;
const DESCRIPTION_MAX = 4000;
const NONCE_MAX = 25;
/** Messages read back to look for an answer; Discord's most. */
const LOOK_BACK = 100;
/** How far Discord's clock and the API's may be apart. */
const CLOCK_SLACK_MS = 60_000;
const SPACES = /\s+/g;
const TRAILING_SLASHES = /\/+$/;
const SNOWFLAKE = /^\d{17,20}$/;

export interface RelayNotice {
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

export interface RelayDeps {
	apiToken: string;
	apiUrl: string;
	botToken: string;
	fetch: (url: string, init: RequestInit) => Promise<Response>;
	log: (line: string) => void;
}

export interface RelayEnv {
	RENOWN_API_URL?: string;
	RENOWN_BOT_API_TOKEN?: string;
	[name: string]: string | undefined;
}

/** The relay's API settings, or null when it should not run. */
export function relayConfig(
	env: RelayEnv
): { apiToken: string; apiUrl: string } | null {
	const apiUrl = env.RENOWN_API_URL?.trim().replace(TRAILING_SLASHES, "") ?? "";
	const apiToken = env.RENOWN_BOT_API_TOKEN?.trim() ?? "";
	if (!(apiToken && /^https?:\/\//.test(apiUrl))) {
		return null;
	}
	return { apiToken, apiUrl };
}

/** The DM a notice becomes: one embed, no pings. The nonce is the notice's
 * own, so one sent again within minutes is still one DM; for later, see
 * `isInChannel`. */
export function noticeMessage(notice: RelayNotice) {
	return {
		allowed_mentions: { parse: [] },
		enforce_nonce: true,
		nonce: notice.id.replaceAll("-", "").slice(0, NONCE_MAX),
		embeds: [
			{
				color: GOLD,
				description: notice.text.slice(0, DESCRIPTION_MAX),
				footer: { text: "Renown support" },
				title: `Ticket #${notice.ticket}`,
				...(notice.link.startsWith("https://") ? { url: notice.link } : {}),
			},
		],
	};
}

function isNotice(value: unknown): value is RelayNotice {
	if (!value || typeof value !== "object") {
		return false;
	}
	const notice = value as Record<string, unknown>;
	return (
		typeof notice.id === "string" &&
		typeof notice.text === "string" &&
		typeof notice.link === "string" &&
		typeof notice.ticket === "number" &&
		typeof notice.to === "string"
	);
}

/** The part of a Discord message that tells which answer it is. */
interface ChannelMessage {
	embeds?: { description?: string; title?: string }[];
	nonce?: number | string;
	timestamp?: string;
}

/** Discord trims what it is sent. */
function plain(text: string | undefined): string {
	return (text ?? "").replace(SPACES, " ").trim();
}

function isMessageOf(message: ChannelMessage, notice: RelayNotice): boolean {
	const dm = noticeMessage(notice);
	if (message.nonce === dm.nonce) {
		return true;
	}
	// The same words from before this answer are another answer's.
	const isEarlier =
		Date.parse(message.timestamp ?? "") <
		Date.parse(notice.at ?? "") - CLOCK_SLACK_MS;
	const [sent] = message.embeds ?? [];
	const [own] = dm.embeds;
	return (
		!isEarlier &&
		sent !== undefined &&
		plain(sent.title) === plain(own?.title) &&
		plain(sent.description) === plain(own?.description)
	);
}

/** Whether the DM channel shows this answer; null when it cannot be read. */
async function isInChannel(
	deps: RelayDeps,
	headers: Record<string, string>,
	channelId: string,
	notice: RelayNotice
): Promise<boolean | null> {
	const read = await deps.fetch(
		`${DISCORD_API}/channels/${channelId}/messages?limit=${LOOK_BACK}`,
		{
			headers,
			method: "GET",
			signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
		}
	);
	if (!read.ok) {
		return null;
	}
	const messages = (await read.json()) as unknown;
	return Array.isArray(messages)
		? messages.some((message: ChannelMessage) => isMessageOf(message, notice))
		: null;
}

type Sent = "delivered" | "failed" | "later";

async function sendOne(deps: RelayDeps, notice: RelayNotice): Promise<Sent> {
	if (!SNOWFLAKE.test(notice.to)) {
		return "failed";
	}
	const headers = {
		Authorization: `Bot ${deps.botToken}`,
		"Content-Type": "application/json",
	};
	const channel = await deps.fetch(`${DISCORD_API}/users/@me/channels`, {
		body: JSON.stringify({ recipient_id: notice.to }),
		headers,
		method: "POST",
		signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
	});
	if (!channel.ok) {
		// 400/403/404: no such user, or one the bot may not DM. Others: later.
		return channel.status >= 400 && channel.status < 405 && channel.status !== 401
			? "failed"
			: "later";
	}
	const { id } = (await channel.json()) as { id?: unknown };
	if (typeof id !== "string") {
		return "later";
	}
	if (notice.again === true) {
		const isThere = await isInChannel(deps, headers, id, notice);
		if (isThere !== false) {
			return isThere ? "delivered" : "later";
		}
	}
	const sent = await deps.fetch(`${DISCORD_API}/channels/${id}/messages`, {
		body: JSON.stringify(noticeMessage(notice)),
		headers,
		method: "POST",
		signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
	});
	if (sent.ok) {
		return "delivered";
	}
	// 403 with code 50007: the player does not take DMs from the bot.
	return sent.status === 403 ? "failed" : "later";
}

/** One round: pull, send, acknowledge. Answers how many went out. */
export async function relayOnce(deps: RelayDeps): Promise<number> {
	const auth = { Authorization: `Bearer ${deps.apiToken}` };
	const pulled = await deps.fetch(
		`${deps.apiUrl}/api/renown/bot/outbox?for=discord`,
		{
			headers: auth,
			method: "GET",
			signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
		}
	);
	if (!pulled.ok) {
		deps.log(`ticket relay: outbox answered ${pulled.status}`);
		return 0;
	}
	const { notices } = (await pulled.json()) as { notices?: unknown };
	const list = Array.isArray(notices) ? notices.filter(isNotice) : [];
	const delivered: string[] = [];
	const failed: string[] = [];
	for (const notice of list) {
		const sent = await sendOne(deps, notice).catch((): Sent => "later");
		if (sent === "delivered") {
			delivered.push(notice.id);
		} else if (sent === "failed") {
			failed.push(notice.id);
		}
	}
	if (delivered.length || failed.length) {
		const ack = await deps.fetch(
			`${deps.apiUrl}/api/renown/bot/outbox/ack?for=discord`,
			{
				body: JSON.stringify({ delivered, failed }),
				headers: { ...auth, "Content-Type": "application/json" },
				method: "POST",
				signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
			}
		);
		if (!ack.ok) {
			deps.log(`ticket relay: ack answered ${ack.status}`);
		}
	}
	if (failed.length) {
		deps.log(`ticket relay: ${failed.length} answers could not be sent by DM`);
	}
	return delivered.length;
}

/** Runs a round every 30 seconds; answers a stop function. */
export function startTicketRelay(deps: RelayDeps): () => void {
	let running = false;
	const tick = () => {
		if (running) {
			return;
		}
		running = true;
		relayOnce(deps)
			.catch(() => {
				deps.log("ticket relay: the API could not be reached");
				return 0;
			})
			.finally(() => {
				running = false;
			});
	};
	const timer = setInterval(tick, RELAY_EVERY_MS);
	tick();
	return () => clearInterval(timer);
}
