import { serve } from "bun";

import { DIRECT_MESSAGES, dmReplier } from "./dm-reply";
import {
	type Activity,
	GatewayClient,
	type GatewayDeps,
	type SocketLike,
} from "./presence-gateway";
import { relayConfig, startTicketRelay } from "./ticket-relay";

// The bot's presence service: one Gateway connection that makes the Renown bot
// show as online in Discord and answers direct messages with a short card of
// the commands that work there (dm-reply.ts). Slash commands do not need it
// (they reach the API at /api/discord/interactions); without it the bot only
// looks offline and leaves DMs unanswered.
//
//   bun src/presence.ts      (from apps/discord, or `bun run presence`)
//
// Reads DISCORD_BOT_TOKEN (required), DISCORD_PRESENCE_TEXT (optional, the
// activity line, default "renown.tf"), DISCORD_PRESENCE_TYPE (optional, 0
// Playing, 2 Listening, 3 Watching or 5 Competing, default 0) and PORT
// (optional, the health port, default 3020). GET /health answers
// {"connected":true} with 200 while the bot is online, 503 otherwise.
// The token is never logged, printed or part of any answer.
//
// With RENOWN_API_URL and RENOWN_BOT_API_TOKEN also set, it DMs players the
// staff answers to their /report tickets (ticket-relay.ts).

export const DEFAULT_PRESENCE_TEXT = "renown.tf";
export const DEFAULT_HEALTH_PORT = 3020;
export const SITE_URL = "https://renown.tf";
const ACTIVITY_TYPES = new Set([0, 2, 3, 5]);
const MAX_ACTIVITY_NAME = 128;
const BOT_PREFIX = /^Bot\s+/i;

export interface PresenceEnv {
	DISCORD_BOT_TOKEN?: string;
	DISCORD_PRESENCE_TEXT?: string;
	DISCORD_PRESENCE_TYPE?: string;
	PORT?: string;
	[name: string]: string | undefined;
}

export interface PresenceConfig {
	activity: Activity;
	port: number;
	token: string;
}

/** The service's settings, or why it cannot start. A problem never holds the token. */
export function presenceConfig(
	env: PresenceEnv
): { config: PresenceConfig } | { problem: string } {
	// A token pasted with its "Bot " prefix still works.
	const token = env.DISCORD_BOT_TOKEN?.trim().replace(BOT_PREFIX, "") ?? "";
	if (!token) {
		return { problem: "DISCORD_BOT_TOKEN is missing." };
	}
	const name =
		env.DISCORD_PRESENCE_TEXT?.trim().slice(0, MAX_ACTIVITY_NAME) ||
		DEFAULT_PRESENCE_TEXT;
	const typeText = env.DISCORD_PRESENCE_TYPE?.trim();
	const type = typeText ? Number(typeText) : 0;
	if (!ACTIVITY_TYPES.has(type)) {
		return {
			problem:
				"DISCORD_PRESENCE_TYPE must be 0, 2, 3 or 5 (Playing, Listening, Watching, Competing).",
		};
	}
	const portText = env.PORT?.trim();
	const port = portText ? Number(portText) : DEFAULT_HEALTH_PORT;
	if (!Number.isInteger(port) || port < 1 || port > 65_535) {
		return { problem: "PORT must be a port number." };
	}
	return { config: { activity: { name, type }, port, token } };
}

/** The health answer: 200 while online, 503 while connecting or reconnecting. */
export function healthResponse(
	request: Request,
	connected: () => boolean
): Response {
	const { pathname } = new URL(request.url);
	if (pathname !== "/health") {
		return new Response("Not found", { status: 404 });
	}
	const isConnected = connected();
	return Response.json(
		{ connected: isConnected },
		{ status: isConnected ? 200 : 503 }
	);
}

function log(line: string): void {
	console.log(`${new Date().toISOString()} ${line}`);
}

function main(): void {
	const result = presenceConfig(process.env);
	if ("problem" in result) {
		log(`presence: cannot start: ${result.problem}`);
		process.exit(1);
	}
	const { config } = result;

	let server: ReturnType<typeof serve> | null = null;
	const deps: GatewayDeps = {
		clearTimeout: (handle) => clearTimeout(handle),
		createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
		fatal: () => {
			server?.stop(true);
			process.exit(1);
		},
		log,
		random: Math.random,
		setTimeout: (fn, ms) => setTimeout(fn, ms),
	};
	const onMessage = dmReplier({
		fetch: (url, init) => fetch(url, init),
		log,
		now: Date.now,
		siteUrl: SITE_URL,
		token: config.token,
	});
	const client = new GatewayClient(
		{
			activity: config.activity,
			intents: DIRECT_MESSAGES,
			onMessage,
			token: config.token,
		},
		deps
	);

	server = serve({
		fetch: (request) => healthResponse(request, () => client.connected),
		hostname: "0.0.0.0",
		port: config.port,
	});
	log(
		`presence: health on :${config.port}/health; activity type ${config.activity.type} "${config.activity.name}"`
	);

	const relay = relayConfig(process.env);
	const stopRelay = relay
		? startTicketRelay({
				...relay,
				botToken: config.token,
				fetch: (url, init) => fetch(url, init),
				log,
			})
		: () => undefined;
	log(
		relay
			? "presence: ticket answers go out by DM"
			: "presence: ticket DMs off (RENOWN_API_URL and RENOWN_BOT_API_TOKEN are not set)"
	);

	const shutdown = (signal: string) => {
		log(`presence: ${signal}, going offline`);
		stopRelay();
		client.stop();
		server?.stop(true);
		// A moment for the close frame to leave, so Discord shows the bot
		// offline at once instead of after its session times out.
		setTimeout(() => process.exit(0), 250);
	};
	process.on("SIGTERM", () => shutdown("SIGTERM"));
	process.on("SIGINT", () => shutdown("SIGINT"));

	client.start();
}

if (import.meta.main) {
	main();
}
