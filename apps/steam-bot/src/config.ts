// The Steam bot's settings, read from the environment:
//
//   STEAM_BOT_ACCOUNT        the bot's Steam account name
//   STEAM_BOT_PASSWORD       its password
//   STEAM_BOT_SHARED_SECRET  the shared secret of its mobile authenticator
//                            (base64), for the Steam Guard codes at sign-in
//   RENOWN_API_URL           the Renown API, such as http://server:3000
//   RENOWN_BOT_API_TOKEN     the bot service token the API checks
//
// Without all five the bot does not start: it says once which names are
// missing (never a value) and waits, so the container does not restart in a
// loop. None of these values is ever logged.

const TRAILING_SLASHES = /\/+$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export const REQUIRED = [
	"STEAM_BOT_ACCOUNT",
	"STEAM_BOT_PASSWORD",
	"STEAM_BOT_SHARED_SECRET",
	"RENOWN_API_URL",
	"RENOWN_BOT_API_TOKEN",
] as const;

export interface SteamBotConfig {
	account: string;
	apiToken: string;
	apiUrl: string;
	password: string;
	sharedSecret: string;
	/** The site, for the links in answers. */
	siteUrl: string;
}

export type ConfigResult =
	| { config: SteamBotConfig }
	| { missing: string[]; problem: string };

export function steamBotConfig(
	env: Record<string, string | undefined>
): ConfigResult {
	const value = (name: string) => env[name]?.trim() ?? "";
	const missing = REQUIRED.filter((name) => !value(name));
	if (missing.length > 0) {
		return {
			missing,
			problem: `not configured: ${missing.join(", ")} not set`,
		};
	}
	const apiUrl = value("RENOWN_API_URL").replace(TRAILING_SLASHES, "");
	if (!/^https?:\/\//.test(apiUrl)) {
		return { missing: [], problem: "RENOWN_API_URL must start with http(s)://" };
	}
	const sharedSecret = value("STEAM_BOT_SHARED_SECRET");
	if (!BASE64.test(sharedSecret)) {
		return {
			missing: [],
			problem: "STEAM_BOT_SHARED_SECRET must be the authenticator's base64 shared secret",
		};
	}
	return {
		config: {
			account: value("STEAM_BOT_ACCOUNT"),
			apiToken: value("RENOWN_BOT_API_TOKEN"),
			apiUrl,
			password: value("STEAM_BOT_PASSWORD"),
			sharedSecret,
			siteUrl: (value("RENOWN_WEB_URL") || "https://renown.tf").replace(
				TRAILING_SLASHES,
				""
			),
		},
	};
}
