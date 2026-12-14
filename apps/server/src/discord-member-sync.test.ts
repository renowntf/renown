import { beforeEach, describe, expect, test } from "bun:test";

import type { Db } from "mongodb";

import {
	ADA,
	BEA,
	DISCORD_LINKS,
	database,
	useDiscordRoutes,
} from "./discord-routes-harness";

// Linked Discord members and Renown's Discord server (discord/member-sync.ts):
// the bot gives and takes only the roles Renown manages, makes a missing one
// only with Manage Roles, and reads a member's boost back into the Server
// Booster title. Discord is a stubbed fetch; nothing leaves the test.
// Example data only: the ids and names below are made up.

useDiscordRoutes();

const db = database as unknown as Db;
const { BOOSTER_TITLE, GITHUB_LINKS } = await import(
	"./github/account-links-store"
);
const { discordBotOf, MANAGED_ROLES } = await import("./discord/guild-roles");
const { DISCORD_SYNCED, syncDiscordMembers } = await import(
	"./discord/member-sync"
);
const { grantEarnedCosmetics } = await import("./cosmetics-earned");

const GUILD = "400000000000000001";
const BOT_USER = "700000000000000001";
const BOT_ROLE = "800000000000000001";
const CONTRIBUTOR_ROLE = "800000000000000002";
const MADE_STAFF_ROLE = "800000000000000003";
const OTHER_ROLE = "800000000000000009";
const ADA_DISCORD = "200000000000000001";
const WALLETS = "renown_cosmetics";
// Discord's Manage Roles permission bit (1 << 28).
const MANAGE_ROLES = "268435456";

interface DiscordWorld {
	botPermissions: string;
	calls: string[];
	members: Record<string, { premium_since?: string | null; roles: string[] }>;
	roles: {
		id: string;
		managed?: boolean;
		name: string;
		permissions: string;
		position: number;
	}[];
}

let world: DiscordWorld;

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		headers: { "content-type": "application/json" },
		status,
	});
}

async function discord(url: string, init: RequestInit): Promise<Response> {
	const path = new URL(url).pathname.replace("/api/v10", "");
	const method = init.method ?? "GET";
	if (method !== "GET") {
		world.calls.push(`${method} ${path}`);
	}
	if (path === "/users/@me") {
		return json({ id: BOT_USER });
	}
	if (path === `/guilds/${GUILD}/roles`) {
		if (method === "POST") {
			const body = JSON.parse(String(init.body)) as {
				name: string;
				permissions: string;
			};
			const made = {
				id: MADE_STAFF_ROLE,
				name: body.name,
				permissions: body.permissions,
				position: 1,
			};
			world.roles.push(made);
			return json(made);
		}
		return json(
			world.roles.map((role) =>
				role.id === BOT_ROLE
					? { ...role, permissions: world.botPermissions }
					: role
			)
		);
	}
	const member = new RegExp(`^/guilds/${GUILD}/members/([0-9]+)$`).exec(path);
	if (member?.[1] === BOT_USER) {
		return json({ roles: [BOT_ROLE] });
	}
	if (member?.[1]) {
		const found = world.members[member[1]];
		return found ? json(found) : json({ message: "Unknown Member" }, 404);
	}
	const role = new RegExp(
		`^/guilds/${GUILD}/members/([0-9]+)/roles/([0-9]+)$`
	).exec(path);
	if (role?.[1] && role[2]) {
		const held = world.members[role[1]]?.roles ?? [];
		world.members[role[1]] = {
			...world.members[role[1]],
			roles:
				method === "PUT"
					? [...held, role[2]]
					: held.filter((id) => id !== role[2]),
		};
		return new Response(null, { status: 204 });
	}
	return json({}, 404);
}

const bot = discordBotOf(
	{
		DISCORD_BOT_TOKEN: "Bot example.token.for-tests-only-0123456789abcdef",
		DISCORD_GUILD_ID: GUILD,
	},
	discord
);

function wallet(steamId: string) {
	return database.documents(WALLETS).find((row) => row._id === steamId) as
		| { equipped?: Record<string, string | null>; owned?: string[] }
		| undefined;
}

beforeEach(() => {
	world = {
		botPermissions: MANAGE_ROLES,
		calls: [],
		members: {
			[ADA_DISCORD]: {
				premium_since: "2026-12-01T00:00:00Z",
				roles: [OTHER_ROLE],
			},
		},
		roles: [
			{ id: GUILD, name: "@everyone", permissions: "0", position: 0 },
			{
				id: CONTRIBUTOR_ROLE,
				name: MANAGED_ROLES.contributor,
				permissions: "0",
				position: 1,
			},
			{ id: OTHER_ROLE, name: "Moderator", permissions: "0", position: 2 },
			{
				id: BOT_ROLE,
				managed: true,
				name: "Renown",
				permissions: "0",
				position: 5,
			},
		],
	};
	database.seed(DISCORD_LINKS, [
		{
			_id: ADA_DISCORD,
			discordName: "Ada on Discord",
			linkedAt: new Date(),
			steamId: ADA.steamId,
		},
	]);
	database.seed(GITHUB_LINKS, [
		{
			_id: "9000001",
			contributions: 3,
			contributor: true,
			login: "example-ada",
			steamId: ADA.steamId,
			userId: ADA.id,
		},
	]);
	database.seed("user", [
		{ _id: ADA.id, role: "admin" },
		{ _id: BEA.id, role: "user" },
	]);
});

describe("Role sync with Renown's Discord server", () => {
	test("the bot needs its token and a real server id", () => {
		expect(bot).not.toBeNull();
		expect(
			discordBotOf({ DISCORD_BOT_TOKEN: "x".repeat(60) }, discord)
		).toBeNull();
		expect(discordBotOf({ DISCORD_GUILD_ID: GUILD }, discord)).toBeNull();
		expect(bot?.token.startsWith("Bot ")).toBe(false);
	});

	test("a linked contributor and admin gets both roles; a missing role is made; other roles stay", async () => {
		if (!bot) {
			throw new Error("no bot");
		}
		const result = await syncDiscordMembers(db, bot, { all: true }, Date.now());
		expect(result.missing).toEqual([]);
		expect(world.calls).toEqual([
			`POST /guilds/${GUILD}/roles`,
			`PUT /guilds/${GUILD}/members/${ADA_DISCORD}/roles/${CONTRIBUTOR_ROLE}`,
			`PUT /guilds/${GUILD}/members/${ADA_DISCORD}/roles/${MADE_STAFF_ROLE}`,
		]);
		expect(
			world.roles.find((role) => role.id === MADE_STAFF_ROLE)
		).toMatchObject({
			name: MANAGED_ROLES.staff,
			permissions: "0",
		});
		expect(world.members[ADA_DISCORD]?.roles).toEqual([
			OTHER_ROLE,
			CONTRIBUTOR_ROLE,
			MADE_STAFF_ROLE,
		]);
		expect(database.documents(DISCORD_LINKS)[0]?.booster).toBe(true);
		await grantEarnedCosmetics(db, ADA.steamId, new Date());
		expect(wallet(ADA.steamId)?.owned).toContain(BOOSTER_TITLE);
	});

	test("without Manage Roles nothing is given or made, and the role names are reported", async () => {
		if (!bot) {
			throw new Error("no bot");
		}
		world.botPermissions = "0";
		const result = await syncDiscordMembers(db, bot, { all: true }, Date.now());
		expect(world.calls).toEqual([]);
		expect(result.missing).toEqual([
			MANAGED_ROLES.contributor,
			MANAGED_ROLES.staff,
		]);
		// The boost is still read: it is only a cosmetic title.
		expect(database.documents(DISCORD_LINKS)[0]?.booster).toBe(true);
	});

	test("a role above the bot's own is never given", async () => {
		if (!bot) {
			throw new Error("no bot");
		}
		world.roles.push({
			id: MADE_STAFF_ROLE,
			name: MANAGED_ROLES.staff,
			permissions: "8",
			position: 9,
		});
		const result = await syncDiscordMembers(db, bot, { all: true }, Date.now());
		expect(result.missing).toEqual([MANAGED_ROLES.staff]);
		expect(world.calls).toEqual([
			`PUT /guilds/${GUILD}/members/${ADA_DISCORD}/roles/${CONTRIBUTOR_ROLE}`,
		]);
	});

	test("after an unlink the roles and the booster title go; roles Renown does not manage stay", async () => {
		if (!bot) {
			throw new Error("no bot");
		}
		await syncDiscordMembers(db, bot, { all: true }, Date.now());
		await grantEarnedCosmetics(db, ADA.steamId, new Date());
		database.seed(DISCORD_LINKS, []);
		world.calls.length = 0;
		await syncDiscordMembers(db, bot, { steamId: ADA.steamId }, Date.now());
		expect(world.calls).toEqual([
			`DELETE /guilds/${GUILD}/members/${ADA_DISCORD}/roles/${CONTRIBUTOR_ROLE}`,
			`DELETE /guilds/${GUILD}/members/${ADA_DISCORD}/roles/${MADE_STAFF_ROLE}`,
		]);
		expect(world.members[ADA_DISCORD]?.roles).toEqual([OTHER_ROLE]);
		expect(wallet(ADA.steamId)?.owned ?? []).not.toContain(BOOSTER_TITLE);
		expect(database.documents(DISCORD_SYNCED)).toEqual([]);
	});

	test("a boost that ends takes the title back, and off", async () => {
		if (!bot) {
			throw new Error("no bot");
		}
		await syncDiscordMembers(db, bot, { all: true }, Date.now());
		await grantEarnedCosmetics(db, ADA.steamId, new Date());
		await db.collection(WALLETS).updateOne({ _id: ADA.steamId } as never, {
			$set: { "equipped.title": BOOSTER_TITLE },
		});
		world.members[ADA_DISCORD] = {
			...world.members[ADA_DISCORD],
			premium_since: null,
			roles: world.members[ADA_DISCORD]?.roles ?? [],
		};
		await syncDiscordMembers(
			db,
			bot,
			{ discordUserId: ADA_DISCORD },
			Date.now()
		);
		expect(wallet(ADA.steamId)?.owned ?? []).not.toContain(BOOSTER_TITLE);
		expect(wallet(ADA.steamId)?.equipped?.title ?? null).toBeNull();
	});
});
