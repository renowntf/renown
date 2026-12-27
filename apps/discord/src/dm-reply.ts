// The bot's answer to a direct message: a short card that says which slash
// commands work right there in the DM, with a button to renown.tf. The
// presence service (presence.ts) gets the messages from the Gateway with the
// DIRECT_MESSAGES intent and posts this answer with the bot token. It answers
// people only (no bots, no server messages) and a channel at most once every
// 30 seconds, so two bots or a flood never make it loop.
//
// No imports: the presence image bundles only presence.ts, presence-gateway.ts
// and this file (infra/dokploy/Dockerfile.discord-presence).

/** The Gateway intent for messages in DMs (not a privileged one). */
export const DIRECT_MESSAGES = 4096;
export const DM_REPLY_GAP_MS = 30_000;
const MAX_CHANNELS = 500;
const CALL_TIMEOUT_MS = 15_000;
const API = "https://discord.com/api/v10";
const GOLD = 0xe7_b5_3b;
const TRAILING_SLASHES = /\/+$/;

const COMMANDS: ReadonlyArray<readonly [string, string]> = [
	["/rank", "level, prestige and board places"],
	["/profile", "titles and showcase"],
	["/stats", "MvM stats, or one class's"],
	["/leaderboard", "the top 10 of a board"],
	["/locker", "earned items and your look"],
	["/live", "servers with mercs on them now"],
	["/link", "connect your Steam account"],
];

/** The one DM a message gets an answer in, or null when it gets none. */
export function dmChannelToAnswer(message: unknown): string | null {
	if (!message || typeof message !== "object") {
		return null;
	}
	const { author, channel_id, guild_id, id } = message as Record<
		string,
		unknown
	>;
	const isBot =
		!author ||
		typeof author !== "object" ||
		(author as Record<string, unknown>).bot === true ||
		(author as Record<string, unknown>).system === true;
	if (guild_id || isBot || typeof channel_id !== "string" || !id) {
		return null;
	}
	return channel_id;
}

/** The answer's body: a gold card and a link button, mentioning no one. */
export function dmReplyBody(siteUrl: string, messageId?: string) {
	const site = siteUrl.replace(TRAILING_SLASHES, "");
	return {
		allowed_mentions: { parse: [] },
		components: [
			{
				components: [{ label: "Open renown.tf", style: 5, type: 2, url: site }],
				type: 1,
			},
		],
		embeds: [
			{
				color: GOLD,
				description: [
					"Type **/** right here and pick a command:",
					...COMMANDS.map(([name, what]) => `**${name}** ${what}`),
				].join("\n"),
				footer: { text: "Renown" },
				title: "Renown bot",
				url: site,
			},
		],
		...(messageId
			? {
					message_reference: {
						fail_if_not_exists: false,
						message_id: messageId,
					},
				}
			: {}),
	};
}

export interface DmReplyDeps {
	fetch: (url: string, init: RequestInit) => Promise<Response>;
	log: (line: string) => void;
	now: () => number;
	siteUrl: string;
	token: string;
}

/** Answers DMs: give it each MESSAGE_CREATE (GatewayOptions.onMessage). */
export function dmReplier(deps: DmReplyDeps): (message: unknown) => void {
	const lastAnswer = new Map<string, number>();
	return (message) => {
		const channel = dmChannelToAnswer(message);
		if (!channel) {
			return;
		}
		const now = deps.now();
		const last = lastAnswer.get(channel);
		if (last !== undefined && now - last < DM_REPLY_GAP_MS) {
			return;
		}
		lastAnswer.delete(channel);
		lastAnswer.set(channel, now);
		if (lastAnswer.size > MAX_CHANNELS) {
			const oldest = lastAnswer.keys().next().value;
			if (oldest !== undefined) {
				lastAnswer.delete(oldest);
			}
		}
		const { id } = message as { id: unknown };
		const body = dmReplyBody(
			deps.siteUrl,
			typeof id === "string" ? id : undefined
		);
		deps
			.fetch(`${API}/channels/${channel}/messages`, {
				body: JSON.stringify(body),
				headers: {
					Authorization: `Bot ${deps.token}`,
					"Content-Type": "application/json",
				},
				method: "POST",
				signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
			})
			.then(
				(response) => {
					if (!response.ok) {
						deps.log(`presence: DM answer failed (${response.status})`);
					}
				},
				() => deps.log("presence: DM answer failed (no connection)")
			);
	};
}
