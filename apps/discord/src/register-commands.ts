import { COMMANDS } from "./commands";

// Registers the bot's slash commands with Discord's REST API, replacing the
// whole set (a bulk overwrite: a removed command goes too). From apps/discord:
//
//   bun src/register-commands.ts            dry run: prints the JSON
//   bun src/register-commands.ts --apply    sends it to Discord
//
// --apply needs DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN in the
// environment (or apps/discord/.env). With DISCORD_GUILD_ID set the commands
// go to that one server, where they update at once; without it they are
// global, which DMs need: a server's own commands never show in a DM.
// A global --apply also turns on the app's user install (Discord's
// "integration types"), keeping the server install as the portal set it, so
// a merc can add Renown to their own account and use it in any DM.
// The token is sent only in the Authorization header: it is never printed,
// logged or part of an error. A dry run makes no network call.

const DISCORD_API = "https://discord.com/api/v10";

export interface RegistrationEnv {
	DISCORD_APPLICATION_ID?: string;
	DISCORD_BOT_TOKEN?: string;
	DISCORD_GUILD_ID?: string;
}

const SNOWFLAKE = /^[0-9]{15,21}$/;

/** Where the commands go, or why they cannot. Never holds the token. */
export function registrationTarget(
	env: RegistrationEnv
): { url: string } | { problem: string } {
	const applicationId = env.DISCORD_APPLICATION_ID?.trim();
	const guildId = env.DISCORD_GUILD_ID?.trim();
	if (!(applicationId && SNOWFLAKE.test(applicationId))) {
		return {
			problem: "DISCORD_APPLICATION_ID is missing or not a Discord id.",
		};
	}
	if (!env.DISCORD_BOT_TOKEN?.trim()) {
		return { problem: "DISCORD_BOT_TOKEN is missing." };
	}
	if (guildId && !SNOWFLAKE.test(guildId)) {
		return { problem: "DISCORD_GUILD_ID is not a Discord id." };
	}
	return {
		url: guildId
			? `${DISCORD_API}/applications/${applicationId}/guilds/${guildId}/commands`
			: `${DISCORD_API}/applications/${applicationId}/commands`,
	};
}

/** The user install: slash commands only, no bot in anyone's server. */
export const USER_INSTALL = {
	oauth2_install_params: {
		permissions: "0",
		scopes: ["applications.commands"],
	},
} as const;

type InstallConfig = Record<string, unknown>;

/** The app's install settings with the user install on; the server install
 *  is kept exactly as it was. Null when there is nothing to change. */
export function withUserInstall(current: unknown): InstallConfig | null {
	const config: InstallConfig =
		current && typeof current === "object"
			? { ...(current as InstallConfig) }
			: {};
	if (config["1"]) {
		return null;
	}
	return { ...config, "1": USER_INSTALL };
}

/** The JSON body Discord gets: every command. */
export function commandsJson(): string {
	return JSON.stringify(COMMANDS, null, 2);
}

export type Sender = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Prints the commands and, with `apply`, sends them. Answers the exit code.
 * `print` gets the JSON and progress lines; nothing printed holds the token.
 */
export async function registerCommands(
	env: RegistrationEnv,
	apply: boolean,
	print: (line: string) => void,
	send: Sender = (url, init) => fetch(url, init)
): Promise<number> {
	print(commandsJson());
	if (!apply) {
		print(
			`Dry run: ${COMMANDS.length} commands, nothing sent. Pass --apply with DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN set to register them.`
		);
		return 0;
	}
	const target = registrationTarget(env);
	if ("problem" in target) {
		print(`Not sent: ${target.problem}`);
		return 1;
	}
	let response: Response;
	try {
		response = await send(target.url, {
			body: commandsJson(),
			headers: {
				Authorization: `Bot ${env.DISCORD_BOT_TOKEN?.trim()}`,
				"Content-Type": "application/json",
			},
			method: "PUT",
			signal: AbortSignal.timeout(15_000),
		});
	} catch {
		print("Not sent: Discord did not answer.");
		return 1;
	}
	if (!response.ok) {
		// Discord's own error text names the problem, never the token.
		const body = (await response.json().catch(() => null)) as {
			message?: unknown;
		} | null;
		const message = typeof body?.message === "string" ? body.message : "";
		print(
			`Discord refused the commands: HTTP ${response.status} ${message}`.trim()
		);
		return 1;
	}
	print(
		`Registered ${COMMANDS.length} commands with Discord${env.DISCORD_GUILD_ID?.trim() ? " for one server (they do not show in DMs)" : ""}.`
	);
	if (env.DISCORD_GUILD_ID?.trim()) {
		return 0;
	}
	return await turnOnUserInstall(env, print, send);
}

/** Turns on the user install (PATCH /applications/@me). Answers the exit code. */
async function turnOnUserInstall(
	env: RegistrationEnv,
	print: (line: string) => void,
	send: Sender
): Promise<number> {
	const headers = {
		Authorization: `Bot ${env.DISCORD_BOT_TOKEN?.trim()}`,
		"Content-Type": "application/json",
	};
	try {
		const current = await send(`${DISCORD_API}/applications/@me`, {
			headers,
			method: "GET",
			signal: AbortSignal.timeout(15_000),
		});
		if (!current.ok) {
			print(
				`Could not read the app's install settings: HTTP ${current.status}`
			);
			return 1;
		}
		const body = (await current.json().catch(() => null)) as {
			integration_types_config?: unknown;
		} | null;
		const config = withUserInstall(body?.integration_types_config);
		if (!config) {
			print("The user install was already on.");
			return 0;
		}
		const changed = await send(`${DISCORD_API}/applications/@me`, {
			body: JSON.stringify({ integration_types_config: config }),
			headers,
			method: "PATCH",
			signal: AbortSignal.timeout(15_000),
		});
		if (!changed.ok) {
			print(`Discord refused the user install: HTTP ${changed.status}`);
			return 1;
		}
	} catch {
		print("Not sent: Discord did not answer about the user install.");
		return 1;
	}
	print(
		"Turned on the user install: Renown can be added to an account for DMs."
	);
	return 0;
}

if (import.meta.main) {
	await import("dotenv/config");
	// Only the three keys the registration reads leave the environment.
	const { DISCORD_APPLICATION_ID, DISCORD_BOT_TOKEN, DISCORD_GUILD_ID } =
		process.env;
	const code = await registerCommands(
		{ DISCORD_APPLICATION_ID, DISCORD_BOT_TOKEN, DISCORD_GUILD_ID },
		process.argv.includes("--apply"),
		(line) => console.log(line)
	);
	process.exit(code);
}
