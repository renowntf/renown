import { describe, expect, test } from "bun:test";
import { parseStaffAnswer } from "@renown/game-data";

import {
	admin,
	ben,
	cal,
	database,
	request,
	send,
	signIn,
	START,
	syncToken,
	useChatRoutes,
} from "./chat-routes-harness";
import { addRow, removeAdmin, saveAdmin } from "./test-helpers/staff-session";

// Server staff and their site accounts: whose row an owner changes, and what a
// ban on every server does to the account's sessions. Example data only.

useChatRoutes();

const ADMINS = "renown_staff_admins";

function seedUsers(benRole: "admin" | "user"): void {
	database.seed("user", [
		{ _id: admin.id, name: admin.name, role: "admin" },
		{ _id: ben.id, name: ben.name, role: benRole },
		{ _id: cal.id, name: cal.name, role: "user" },
	]);
	signIn(admin, "admin");
}

/** A row on the list as an admin or a moderator, not an owner. */
function listed(
	merc: { name: string; steamId: string },
	role: "admin" | "moderator"
) {
	return {
		_id: merc.steamId,
		addedBy: { id: "chat-owner", name: "Example Owner" },
		flags: role === "admin" ? "bcdefgjk" : "bcejk",
		immunity: role === "admin" ? 80 : 50,
		name: merc.name,
		role,
		servers: ["teufort-01"],
		steamId: merc.steamId,
		updatedAt: new Date(START),
	};
}

/** The same row as the page sends it, on every server. */
function edited(merc: { name: string; steamId: string }) {
	const { flags, immunity, name, steamId } = listed(merc, "admin");
	return { flags, immunity, name, role: "admin", servers: ["*"], steamId };
}

const serversOf = (steamId: string) =>
	database.documents(ADMINS).find((row) => row._id === steamId)?.servers;

describe("Staff: the row of a site admin", () => {
	test("an owner changes and removes it", async () => {
		seedUsers("admin");
		database.seed(ADMINS, [listed(ben, "admin")]);
		expect((await saveAdmin(edited(ben))).response.status).toBe(200);
		expect(serversOf(ben.steamId)).toEqual(["*"]);
		expect((await removeAdmin(ben.steamId)).response.status).toBe(200);
		expect(serversOf(ben.steamId)).toBeUndefined();
	});

	test("an admin on the list changes neither their own row nor another's", async () => {
		seedUsers("admin");
		database.seed(ADMINS, [listed(admin, "admin"), listed(ben, "admin")]);
		for (const merc of [admin, ben]) {
			for (const answer of [
				await saveAdmin(edited(merc)),
				await removeAdmin(merc.steamId),
			]) {
				expect(answer.response.status).toBe(403);
				expect(answer.data.error).toBe("Only an owner changes a site admin");
			}
			expect(serversOf(merc.steamId)).toEqual(["teufort-01"]);
		}
		expect(database.documents("renown_staff_log")).toHaveLength(0);
	});

	test("an admin on the list still changes everyone else", async () => {
		seedUsers("user");
		database.seed(ADMINS, [listed(admin, "admin"), listed(cal, "moderator")]);
		expect((await saveAdmin(edited(cal))).response.status).toBe(200);
		expect((await removeAdmin(cal.steamId)).response.status).toBe(200);
		expect(serversOf(cal.steamId)).toBeUndefined();
	});

	test("the view marks site admins, on the list or not", async () => {
		seedUsers("admin");
		database.seed(ADMINS, [listed(ben, "admin"), listed(cal, "moderator")]);
		const view = parseStaffAnswer(
			await (await request("/api/renown/admin/staff")).json()
		);
		const marks = view?.admins.map((row) => [row.steamId, row.siteAdmin]);
		expect(new Map(marks as [string, boolean][])).toEqual(
			new Map([
				[admin.steamId, true],
				[ben.steamId, true],
				[cal.steamId, false],
			])
		);
	});
});

describe("Staff: a ban and the account's sessions", () => {
	const sessions = () =>
		database.documents("session").map((row) => String(row._id));

	function seedSessions(): void {
		seedUsers("user");
		database.seed("session", []);
		addRow("session", { _id: "ben-phone", userId: ben.id });
		addRow("session", { _id: "ben-desktop", userId: ben.id });
		addRow("session", { _id: "cal-desktop", userId: cal.id });
	}

	async function ban(servers: string[]): Promise<number> {
		const { response } = await send("POST", "/api/renown/admin/staff/bans", {
			minutes: 60,
			reason: "Cheating",
			servers,
			steamId: ben.steamId,
		});
		return response.status;
	}

	test("a ban on every server signs the account out everywhere", async () => {
		seedSessions();
		expect(await ban(["*"])).toBe(200);
		expect(sessions()).toEqual(["cal-desktop"]);
	});

	test("a ban on one server keeps the account signed in", async () => {
		seedSessions();
		expect(await ban(["teufort-01"])).toBe(200);
		expect(sessions()).toHaveLength(3);
	});

	test("a ban typed in game, or made by StAC, does the same", async () => {
		for (const stac of [false, true]) {
			seedSessions();
			const { response } = await send(
				"POST",
				"/api/game/staff/bans",
				{
					action: "ban",
					minutes: 0,
					reason: "Aimbot",
					server: "teufort-01",
					stac,
					steamId64: ben.steamId,
				},
				{ authorization: `Bearer ${syncToken}` }
			);
			expect(response.status).toBe(200);
			expect(sessions()).toEqual(["cal-desktop"]);
		}
	});
});
