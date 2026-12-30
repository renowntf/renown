import { describe, expect, test } from "bun:test";
import { parseAdminOverview, parseAdminPlayers } from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	ben,
	database,
	mod,
	request,
	START,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";
import { signInStaff } from "./test-helpers/staff-session";

// Staff give and end a Renown Pass by hand (routes/admin-pass.ts), and the
// log says who. Example data only: every name and Steam ID is made up.

useChatRoutes();

const DAY = 86_400_000;
const change = (steamId: string, body: unknown) =>
	send("POST", `/api/renown/admin/players/${steamId}/pass`, body);

function seedUsers(): void {
	database.seed("user", [
		{ _id: admin.id, name: admin.name, role: "admin" },
		{ _id: ada.id, name: ada.name, role: "user" },
	]);
}

async function passOf(steamId: string) {
	const response = await request(`/api/renown/admin/players?q=${steamId}`);
	expect(response.status).toBe(200);
	return parseAdminPlayers(await response.json())?.players[0]?.pass;
}

describe("Admin portal: the Renown Pass", () => {
	test("an admin gives a Pass and ends it, and the log keeps both", async () => {
		seedUsers();
		signIn(admin, "admin");
		expect(await passOf(ada.steamId)).toBeNull();
		const given = await change(ada.steamId, {
			action: "give",
			days: 30,
			reason: "Testing private servers",
		});
		expect(given.response.status).toBe(200);
		const until = new Date(START + 30 * DAY).toISOString();
		expect(given.data).toEqual({ pass: { until } });
		expect(await passOf(ada.steamId)).toEqual({ until });

		const twice = await change(ada.steamId, { action: "give", days: 5 });
		expect(twice.response.status).toBe(409);
		expect(await passOf(ada.steamId)).toEqual({ until });

		advance(1000);
		const ended = await change(ada.steamId, { action: "end" });
		expect(ended.response.status).toBe(200);
		expect(ended.data).toEqual({ pass: null });
		expect(await passOf(ada.steamId)).toBeNull();
		expect((await change(ada.steamId, { action: "end" })).response.status).toBe(
			409
		);

		const overview = parseAdminOverview(
			await (await request("/api/renown/admin/overview")).json()
		);
		const lines = overview?.passes.map(({ by, label, reason, target }) => ({
			by,
			label,
			reason,
			target,
		}));
		expect(lines).toEqual([
			{
				by: admin.name,
				label: "Ended a Renown Pass",
				reason: "",
				target: ada.name,
			},
			{
				by: admin.name,
				label: "Gave a Renown Pass",
				reason: "Testing private servers",
				target: ada.name,
			},
		]);
		expect(overview?.actions).toHaveLength(2);
	});

	test("a guest, a merc and a mod get 403, and an old second step asks again", async () => {
		seedUsers();
		const give = { action: "give", days: 30 };
		expect((await change(ada.steamId, give)).response.status).toBe(403);
		signIn(ada);
		expect((await change(ada.steamId, give)).response.status).toBe(403);
		signIn(mod, "mod");
		expect((await change(ada.steamId, give)).response.status).toBe(403);
		signInStaff("admin", new Date(START - DAY));
		expect((await change(ada.steamId, give)).response.status).toBe(403);
		expect(database.documents("renown_pass")).toHaveLength(0);
	});

	test("a wrong length, a wrong ID and an unknown merc are refused", async () => {
		signIn(admin, "admin");
		const status = async (steamId: string, days: number) =>
			(await change(steamId, { action: "give", days })).response.status;
		expect(await status(ben.steamId, 0)).toBe(400);
		expect(await status(ben.steamId, 367)).toBe(400);
		expect(await status("example", 30)).toBe(400);
		expect(await status("76561198000009777", 30)).toBe(404);
	});
});
