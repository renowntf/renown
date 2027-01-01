import { afterEach, describe, expect, test } from "bun:test";
import {
	confirmActions,
	PLAYER_QUERY_MAX,
	parseAdminOverview,
	parseAdminPlayers,
	parseTeamAnswer,
} from "@renown/game-data";
import { forgetSteamVanity } from "discord/steam-vanity";

import {
	ada,
	admin,
	advance,
	ben,
	cal,
	database,
	mod,
	request,
	START,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";
import { realFetch, testEnv } from "./renown-routes-harness";
import { seedConfirmation } from "./test-helpers/staff-session";

// The Team page (grant and take back mod, with an audit log), the player
// lookup and the Overview. Example data only: every name, Steam ID and
// address is made up.

useChatRoutes();

const roleOf = (id: string) =>
	database.documents("user").find((user) => user._id === id)?.role;

function seedUsers(): void {
	database.seed("user", [
		{ _id: admin.id, name: admin.name, role: "admin" },
		{ _id: mod.id, name: mod.name, role: "mod" },
		{
			_id: ada.id,
			createdAt: new Date(START - 86_400_000),
			email: "ada@example.com",
			name: ada.name,
			role: "user",
		},
		{ _id: ben.id, banned: true, name: ben.name },
		{ _id: "other-admin", name: "Example Owner", role: "admin" },
	]);
}

/** A role change with its "Confirm it's you" given (second-step-reset-routes). */
function setRole(userId: string, role: "mod" | null, origin?: string) {
	seedConfirmation(admin.id, confirmActions.role(userId), new Date());
	return send(
		"POST",
		`/api/renown/admin/team/${userId}/role`,
		{ role },
		origin ? { origin } : {}
	);
}

async function team() {
	const response = await request("/api/renown/admin/team");
	expect(response.status).toBe(200);
	const answer = parseTeamAnswer(await response.json());
	if (!answer) {
		throw new Error("The team answer has the wrong shape");
	}
	return answer;
}

async function players(q: string) {
	const response = await request(
		`/api/renown/admin/players?q=${encodeURIComponent(q)}`
	);
	expect(response.status).toBe(200);
	const text = await response.text();
	expect(text).not.toContain("example.com");
	return parseAdminPlayers(JSON.parse(text))?.players ?? [];
}

describe("Admin portal: the team", () => {
	test("an admin makes a merc a mod and takes it back, and the log says who", async () => {
		seedUsers();
		signIn(admin, "admin");
		const granted = await setRole(ada.id, "mod");
		expect(granted.response.status).toBe(200);
		expect(roleOf(ada.id)).toBe("mod");
		const answer = await team();
		expect(answer.members.map((m) => `${m.role} ${m.name}`)).toEqual([
			"admin Example Admin",
			"admin Example Owner",
			"mod Example Mod",
			"mod Example Saxton",
		]);
		expect(answer.members.find((m) => m.userId === ada.id)?.steamId).toBe(
			ada.steamId
		);
		expect(answer.log).toEqual([
			expect.objectContaining({
				action: "grant_mod",
				by: { id: admin.id, name: admin.name },
				target: { id: ada.id, name: ada.name },
			}),
		]);

		advance(60_000);
		const revoked = await setRole(ada.id, null);
		expect(revoked.response.status).toBe(200);
		expect(roleOf(ada.id)).toBe("user");
		expect((await team()).log.map((entry) => entry.action)).toEqual([
			"revoke_mod",
			"grant_mod",
		]);
	});

	test("the new mod's next request opens the mod areas", async () => {
		seedUsers();
		signIn(admin, "admin");
		expect((await setRole(cal.id, "mod")).response.status).toBe(404);
		expect((await setRole(ada.id, "mod")).response.status).toBe(200);
		// The test session stands in for Better Auth reading the stored role.
		signIn(ada, roleOf(ada.id) as "mod");
		const me = await request("/api/renown/admin/me");
		expect(((await me.json()) as { role: string }).role).toBe("mod");
		expect((await request("/api/renown/admin/team")).status).toBe(403);
	});

	test("an admin cannot change their own role, another admin's or a role twice", async () => {
		seedUsers();
		signIn(admin, "admin");
		expect((await setRole(admin.id, null)).response.status).toBe(409);
		expect((await setRole("other-admin", "mod")).response.status).toBe(409);
		expect((await setRole(mod.id, "mod")).response.status).toBe(409);
		expect((await setRole(ada.id, null)).response.status).toBe(409);
		expect(roleOf("other-admin")).toBe("admin");
		expect(database.documents("renown_staff_role_log")).toHaveLength(0);
	});

	test("a bad role, a bad body or another site's write changes nothing", async () => {
		seedUsers();
		signIn(admin, "admin");
		const asAdmin = await send(
			"POST",
			`/api/renown/admin/team/${ada.id}/role`,
			{ role: "admin" }
		);
		expect(asAdmin.response.status).toBe(400);
		const notJson = await request(`/api/renown/admin/team/${ada.id}/role`, {
			body: JSON.stringify({ role: "mod" }),
			headers: { "content-type": "text/plain" },
			method: "POST",
		});
		expect(notJson.status).toBe(415);
		const foreign = await setRole(ada.id, "mod", "https://evil.example");
		expect(foreign.response.status).toBe(403);
		expect(roleOf(ada.id)).toBe("user");
		expect(database.documents("renown_staff_role_log")).toHaveLength(0);
	});

	test("a mod cannot grant or take back mod", async () => {
		seedUsers();
		signIn(mod, "mod");
		expect((await setRole(ada.id, "mod")).response.status).toBe(403);
		expect((await setRole(mod.id, null)).response.status).toBe(403);
		expect(roleOf(ada.id)).toBe("user");
		expect(roleOf(mod.id)).toBe("mod");
	});
});

describe("Admin portal: the player lookup", () => {
	test("a Steam ID finds the account, its sign-ins, role, mute and last game", async () => {
		seedUsers();
		// Seeding a collection replaces it: the Steam sign-in goes back in.
		database.seed("account", [
			{ accountId: ada.steamId, providerId: "steam", userId: ada.id },
			{ accountId: "ada-github", providerId: "github", userId: ada.id },
			{ accountId: ada.id, providerId: "credential", userId: ada.id },
		]);
		database.seed("renown_chat_mutes", [
			{
				_id: ada.steamId,
				at: new Date(START),
				by: { id: admin.id, name: admin.name },
				byRole: "admin",
				name: ada.name,
				reason: "Spamming the chat",
				until: new Date(START + 600_000),
			},
		]);
		database.seed("renown_server_progress", [
			{
				serverId: "teufort-01",
				steamId: ada.steamId,
				syncedAt: new Date(START - 60_000),
			},
		]);
		signIn(mod, "mod");
		const [found] = await players(ada.steamId);
		expect(found).toEqual({
			banned: false,
			chatMute: {
				at: new Date(START).toISOString(),
				by: admin.name,
				reason: "Spamming the chat",
				until: new Date(START + 600_000).toISOString(),
			},
			image: null,
			joinedAt: new Date(START - 86_400_000).toISOString(),
			lastGame: {
				at: new Date(START - 60_000).toISOString(),
				serverId: "teufort-01",
			},
			links: ["steam", "email", "github"],
			name: ada.name,
			pass: null,
			role: null,
			steamId: ada.steamId,
			userId: ada.id,
		});
	});

	test("shows a ban of the game servers while it holds, with or without an account", async () => {
		seedUsers();
		signIn(mod, "mod");
		const stranger = "76561198000009500";
		const seedBans = (expiresAt: Date | null, servers = ["*"]) =>
			database.seed(
				"renown_staff_bans",
				[ada.steamId, stranger].map((steamId) => ({
					_id: steamId,
					expiresAt,
					name: "Example Stranger",
					servers,
					steamId,
				}))
			);
		const later = new Date(START + 60_000);
		seedBans(later);
		expect((await players(ada.steamId))[0]?.banned).toBe(true);
		const [found] = await players(stranger);
		expect(found).toMatchObject({
			banned: true,
			name: "Example Stranger",
			steamId: stranger,
			userId: null,
		});
		expect(found?.bannedOn).toBeUndefined();
		// A ban on some servers names them.
		seedBans(later, ["teufort-01"]);
		for (const steamId of [ada.steamId, stranger]) {
			expect((await players(steamId))[0]).toMatchObject({
				banned: true,
				bannedOn: ["teufort-01"],
			});
		}
		// One that ran out, then one that was lifted.
		advance(60_000);
		expect((await players(ada.steamId))[0]?.banned).toBe(false);
		expect(await players(stranger)).toEqual([]);
		seedBans(null);
		expect(await players(stranger)).toHaveLength(1);
		database.seed("renown_staff_bans", []);
		expect((await players(ada.steamId))[0]?.banned).toBe(false);
		expect(await players(stranger)).toEqual([]);
	});

	test("a name search ignores case and treats the text as text", async () => {
		seedUsers();
		signIn(mod, "mod");
		const names = (await players("example")).map((p) => p.name).sort();
		expect(names).toEqual([
			"Example Admin",
			"Example Gray",
			"Example Mod",
			"Example Owner",
			"Example Saxton",
		]);
		expect((await players("gray"))[0]).toMatchObject({
			banned: true,
			steamId: ben.steamId,
		});
		expect(await players("E.ample")).toEqual([]);
		expect(await players(".*")).toEqual([]);
	});

	test("a timed ban shows as banned only until it ends", async () => {
		seedUsers();
		database.seed("user", [
			...database.documents("user").filter((user) => user._id !== ben.id),
			{
				_id: ben.id,
				banExpires: new Date(START + 60_000),
				banned: true,
				name: ben.name,
			},
		]);
		signIn(mod, "mod");
		expect((await players(ben.steamId))[0]?.banned).toBe(true);
		advance(60_001);
		expect((await players(ben.steamId))[0]?.banned).toBe(false);
	});

	test("a merc who only played shows by Steam ID; a short search is refused", async () => {
		database.seed("renown_server_progress", [
			{ steamId: "76561198000009555", syncedAt: new Date(START - 1000) },
		]);
		signIn(mod, "mod");
		expect(await players("76561198000009555")).toEqual([
			expect.objectContaining({
				links: [],
				steamId: "76561198000009555",
				userId: null,
			}),
		]);
		expect(await players("76561198000009556")).toEqual([]);
		expect((await request("/api/renown/admin/players?q=a")).status).toBe(400);
	});
});

describe("Admin portal: the player lookup by a custom link", () => {
	const LINK = "https://steamcommunity.com/id/example-ada";
	const names: string[] = [];

	/** Steam knows "example-ada" and nobody else. */
	function steamAnswers(): void {
		Object.assign(testEnv, { STEAM_API_KEY: "0123456789abcdef".repeat(2) });
		globalThis.fetch = ((input: Request | URL | string) => {
			const url = new URL(String(input instanceof Request ? input.url : input));
			const name = url.searchParams.get("vanityurl") ?? "";
			names.push(name);
			return Promise.resolve(
				Response.json({
					response:
						name === "example-ada"
							? { steamid: ada.steamId, success: 1 }
							: { success: 42 },
				})
			);
		}) as typeof fetch;
	}

	afterEach(() => {
		Object.assign(testEnv, { STEAM_API_KEY: undefined });
		globalThis.fetch = realFetch;
		forgetSteamVanity();
		names.length = 0;
	});

	test("Steam says whose link it is", async () => {
		seedUsers();
		steamAnswers();
		signIn(mod, "mod");
		expect((await players(LINK)).map((player) => player.steamId)).toEqual([
			ada.steamId,
		]);
		const long = `${LINK}/?from=${"x".repeat(200)}`.slice(0, PLAYER_QUERY_MAX);
		expect(await players(long)).toHaveLength(1);
		expect(await players("steamcommunity.com/id/example-nobody")).toEqual([]);
		// The second search asked from memory.
		expect(names).toEqual(["example-ada", "example-nobody"]);
	});

	test("nobody is found while Steam cannot be asked", async () => {
		seedUsers();
		signIn(mod, "mod");
		expect(await players(LINK)).toEqual([]);
	});

	test("Steam is not asked for a merc, or for any other text", async () => {
		seedUsers();
		steamAnswers();
		signIn(mod, "mod");
		await players(ada.name);
		signIn(ada);
		const refused = await request(
			`/api/renown/admin/players?q=${encodeURIComponent(LINK)}`
		);
		expect(refused.status).toBe(403);
		expect(names).toEqual([]);
	});
});

describe("Admin portal: the overview", () => {
	test("counts open reports and mutes in force, and lists chat and team actions", async () => {
		seedUsers();
		database.seed("renown_chat_reports", [
			{ _id: "1", status: "open" },
			{ _id: "2", status: "open" },
			{ _id: "3", status: "closed" },
		]);
		database.seed("renown_chat_mutes", [
			{ _id: ben.steamId, until: null },
			{ _id: cal.steamId, until: new Date(START + 60_000) },
			{ _id: ada.steamId, until: new Date(START - 60_000) },
		]);
		database.seed("renown_chat_mod_log", [
			{
				_id: "log-1",
				action: "mute",
				at: new Date(START - 120_000),
				by: { id: mod.id, name: mod.name },
				reason: "Spamming the chat",
				target: { name: cal.name, steamId: cal.steamId },
			},
		]);
		signIn(admin, "admin");
		expect((await setRole(ada.id, "mod")).response.status).toBe(200);
		signIn(mod, "mod");
		const response = await request("/api/renown/admin/overview");
		expect(response.status).toBe(200);
		const overview = parseAdminOverview(await response.json());
		expect(overview?.reports).toBe(2);
		expect(overview?.mutes).toBe(2);
		expect(
			overview?.actions.map((a) => `${a.label} ${a.target} by ${a.by}`)
		).toEqual([
			`Made mod ${ada.name} by ${admin.name}`,
			`Muted ${cal.name} by ${mod.name}`,
		]);
		// The staff log of the portal shows the role changes next to the chat's.
		expect(
			overview?.roles.map(
				(entry) => `${entry.action} ${entry.target.name} by ${entry.by.name}`
			)
		).toEqual([`grant_mod ${ada.name} by ${admin.name}`]);
	});
});
