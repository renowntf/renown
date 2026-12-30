import { TicketApi } from "./api";
import { SteamBot } from "./bot";
import { type SteamBotConfig, steamBotConfig } from "./config";

// The Renown Steam bot: signs in to Steam as the bot account, accepts friend
// requests, opens tickets from chat and sends staff answers back (bot.ts).
//
//   node dist/main.mjs     (bun run build first; see infra/dokploy/Dockerfile.steam-bot)
//
// Settings: config.ts. Without them it logs one line and idles, so the
// container stays up without a restart loop. Node runs it, not Bun, because
// steam-user is a Node library.

const OUTBOX_EVERY_MS = 30_000;
/** After a sign-in Steam refused: never hammer it, or it locks the account. */
const RETRY_MS = 15 * 60_000;
const RATE_LIMITED_MS = 60 * 60_000;
/** EResult values steam-user reports on failed sign-ins. */
const ERESULT = { InvalidPassword: 5, RateLimitExceeded: 84 } as const;
/** EFriendRelationship. */
const FRIEND = 3;
const REQUEST_RECIPIENT = 2;
const ONLINE = 1;

function log(line: string): void {
	console.log(`${new Date().toISOString()} ${line}`);
}

interface SteamId {
	getSteamID64(): string;
}

/** A line of a chat, as steam-user's getFriendMessageHistory answers it. */
interface ChatLine {
	message: string;
	sender: SteamId;
}

function idle(problem: string): void {
	log(`steam bot: off, ${problem}`);
	// Keeps the process (and the container) up without doing anything.
	const timer = setInterval(() => undefined, 1 << 30);
	const stop = () => {
		clearInterval(timer);
		process.exit(0);
	};
	process.on("SIGTERM", stop);
	process.on("SIGINT", stop);
}

async function run(config: SteamBotConfig): Promise<void> {
	const { default: SteamUser } = await import("steam-user");
	const { default: SteamTotp } = await import("steam-totp");
	const steam = new SteamUser({
		autoRelogin: true,
		dataDirectory: process.env.STEAM_BOT_DATA_DIR || null,
	});
	const api = new TicketApi({
		apiToken: config.apiToken,
		apiUrl: config.apiUrl,
		fetch: (url, init) => fetch(url, init),
	});
	const bot = new SteamBot({
		api,
		client: {
			addFriend: (steamId) => steam.addFriend(steamId),
			isFriend: (steamId) => steam.myFriends?.[steamId] === FRIEND,
			send: async (steamId, text) => {
				await steam.chat.sendFriendMessage(steamId, text);
			},
			sentSince: async (steamId, since) => {
				const history = await steam.chat.getFriendMessageHistory(steamId, {
					startTime: since,
					wantBbcode: false,
				});
				return (history.messages as ChatLine[])
					.filter((line) => line.sender.getSteamID64() !== steamId)
					.map((line) => line.message);
			},
		},
		log,
		now: Date.now,
	});

	let loggedOn = false;
	let retry: ReturnType<typeof setTimeout> | null = null;
	const logOn = () => {
		retry = null;
		steam.logOn({
			accountName: config.account,
			password: config.password,
			twoFactorCode: SteamTotp.generateAuthCode(config.sharedSecret),
		});
	};

	steam.on("steamGuard", (domain: string | null, callback: (code: string) => void, lastCodeWrong: boolean) => {
		if (domain) {
			log("steam bot: Steam asked for an email code; the account needs a mobile authenticator");
			return;
		}
		// A code that was just used is refused: wait for the next one.
		setTimeout(
			() => callback(SteamTotp.generateAuthCode(config.sharedSecret)),
			lastCodeWrong ? 30_000 : 0
		);
	});
	steam.on("loggedOn", () => {
		loggedOn = true;
		log("steam bot: signed in");
		steam.setPersona(ONLINE);
		for (const [steamId, relation] of Object.entries(steam.myFriends ?? {})) {
			if (relation === REQUEST_RECIPIENT) {
				bot.onFriendRequest(steamId);
			}
		}
	});
	steam.on("friendRelationship", (steamId: SteamId, relation: number) => {
		if (relation === REQUEST_RECIPIENT) {
			bot.onFriendRequest(steamId.getSteamID64());
		}
	});
	steam.chat.on("friendMessage", (message: { message?: string; steamid_friend: SteamId }) => {
		const steamId = message.steamid_friend.getSteamID64();
		const name = steam.users?.[steamId]?.player_name;
		bot
			.onMessage(steamId, message.message ?? "", typeof name === "string" ? name : undefined)
			.catch(() => log("steam bot: could not answer a message"));
	});
	steam.on("disconnected", () => {
		loggedOn = false;
		log("steam bot: disconnected; steam-user signs in again");
	});
	steam.on("error", (error: { eresult?: number }) => {
		loggedOn = false;
		const wait = error.eresult === ERESULT.RateLimitExceeded ? RATE_LIMITED_MS : RETRY_MS;
		const why =
			error.eresult === ERESULT.InvalidPassword
				? "the account name or password was refused"
				: `Steam refused the sign-in (EResult ${error.eresult ?? "unknown"})`;
		log(`steam bot: ${why}; trying again in ${wait / 60_000} minutes`);
		if (!retry) {
			retry = setTimeout(logOn, wait);
		}
	});

	let delivering = false;
	const outbox = setInterval(() => {
		if (!loggedOn || delivering) {
			return;
		}
		delivering = true;
		bot
			.deliverOutbox()
			.catch(() => log("steam bot: the Renown API could not be reached"))
			.finally(() => {
				delivering = false;
			});
	}, OUTBOX_EVERY_MS);

	const shutdown = () => {
		clearInterval(outbox);
		if (retry) {
			clearTimeout(retry);
		}
		steam.logOff();
		setTimeout(() => process.exit(0), 500);
	};
	process.on("SIGTERM", shutdown);
	process.on("SIGINT", shutdown);
	logOn();
}

// The entry file only: the tests import bot.ts, parse.ts and api.ts, never this.
const result = steamBotConfig(process.env);
if ("problem" in result) {
	idle(result.problem);
} else {
	run(result.config).catch(() => idle("steam-user could not start"));
}
