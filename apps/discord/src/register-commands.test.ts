import { describe, expect, test } from "bun:test";

import { COMMANDS } from "./commands";
import {
	registerCommands,
	USER_INSTALL,
	withUserInstall,
} from "./register-commands";

// The registration on a fake Discord: where the commands go, the user
// install it turns on, and that the token never reaches what is printed.

const TOKEN = "example-token-not-real";
const ENV = {
	DISCORD_APPLICATION_ID: "100000000000000001",
	DISCORD_BOT_TOKEN: TOKEN,
};

interface Sent {
	body: unknown;
	method: string;
	url: string;
}

function fakeDiscord(installConfig: unknown) {
	const sent: Sent[] = [];
	const send = async (url: string, init: RequestInit) => {
		sent.push({
			body: init.body ? JSON.parse(String(init.body)) : null,
			method: init.method ?? "GET",
			url,
		});
		return init.method === "GET"
			? Response.json({ integration_types_config: installConfig })
			: Response.json({});
	};
	return { send, sent };
}

describe("registration", () => {
	test("every command shows in servers and DMs, for both installs", () => {
		for (const command of COMMANDS) {
			expect(command.contexts).toEqual([0, 1, 2]);
			expect(command.integration_types).toEqual([0, 1]);
		}
	});

	test("global: the commands, then the user install, server install kept", async () => {
		const server = {
			oauth2_install_params: { permissions: "2048", scopes: ["bot"] },
		};
		const discord = fakeDiscord({ "0": server });
		const printed: string[] = [];
		const code = await registerCommands(
			ENV,
			true,
			(line) => printed.push(line),
			discord.send
		);
		expect(code).toBe(0);
		expect(discord.sent.map((entry) => `${entry.method} ${entry.url}`)).toEqual(
			[
				"PUT https://discord.com/api/v10/applications/100000000000000001/commands",
				"GET https://discord.com/api/v10/applications/@me",
				"PATCH https://discord.com/api/v10/applications/@me",
			]
		);
		expect(discord.sent[2]?.body).toEqual({
			integration_types_config: { "0": server, "1": USER_INSTALL },
		});
		expect(printed.join("\n")).not.toContain(TOKEN);
	});

	test("one server: no user install change", async () => {
		const discord = fakeDiscord({});
		const code = await registerCommands(
			{ ...ENV, DISCORD_GUILD_ID: "200000000000000001" },
			true,
			() => undefined,
			discord.send
		);
		expect(code).toBe(0);
		expect(discord.sent).toHaveLength(1);
		expect(discord.sent[0]?.url).toContain("/guilds/200000000000000001/");
	});

	test("an install already on is left alone", () => {
		expect(withUserInstall({ "1": {} })).toBeNull();
		expect(withUserInstall(undefined)).toEqual({ "1": USER_INSTALL });
	});
});
