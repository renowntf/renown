import { describe, expect, test } from "bun:test";
import { parseStaffAnswer } from "@renown/game-data";

import {
	admin,
	advance,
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

describe("Staff: adding an admin", () => {
	const added = { ...edited(cal), add: true };

	test("somebody on the list already is refused, and stays as they are", async () => {
		seedUsers("user");
		expect((await saveAdmin(added)).response.status).toBe(200);
		const before = database.documents(ADMINS);
		const again = await saveAdmin({ ...added, servers: ["teufort-01"] });
		expect(again.response.status).toBe(409);
		expect(again.data.error).toBe(
			"This admin is on the list already. Nothing was saved."
		);
		expect(database.documents(ADMINS)).toEqual(before);
		// Edit still changes them.
		const edit = { ...edited(cal), servers: ["teufort-01"] };
		expect((await saveAdmin(edit)).response.status).toBe(200);
		expect(serversOf(cal.steamId)).toEqual(["teufort-01"]);
	});
});

describe("Staff: editing an admin", () => {
	const from = new Date(START).toISOString();
	const seedMod = () => {
		seedUsers("user");
		database.seed(ADMINS, [listed(cal, "moderator")]);
	};

	test("an edit of an old copy of the page is refused", async () => {
		seedMod();
		advance(1000);
		const theirs = { ...edited(cal), from };
		expect((await saveAdmin(theirs)).response.status).toBe(200);
		const kept = database.documents(ADMINS);
		// The same edit sent again is no change.
		expect((await saveAdmin(theirs)).response.status).toBe(200);
		const mine = { ...theirs, immunity: 20 };
		const stale = await saveAdmin(mine);
		expect(stale.response.status).toBe(409);
		expect(stale.data.error).toBe(
			"Somebody changed this admin's entry after you opened this page. Nothing was saved. Look at what is set now, then make your change."
		);
		const old = await saveAdmin({ ...mine, from: undefined });
		expect(old.response.status).toBe(409);
		expect(database.documents(ADMINS)).toEqual(kept);
		expect(database.documents("renown_staff_log")).toHaveLength(1);
		const newer = { ...mine, from: new Date(START + 1000).toISOString() };
		expect((await saveAdmin(newer)).response.status).toBe(200);
	});

	test("an edit does not put a removed admin back", async () => {
		seedMod();
		expect((await removeAdmin(cal.steamId)).response.status).toBe(200);
		const back = await saveAdmin({ ...edited(cal), add: undefined, from });
		expect(back.response.status).toBe(409);
		expect(database.documents(ADMINS)).toEqual([]);
	});
});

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

describe("Staff: who a ban is for", () => {
	const BANS = "/api/renown/admin/staff/bans";
	const body = { minutes: 60, reason: "Cheating", servers: ["*"] };
	const accountOf = (id: string) =>
		database.documents("user").find((row) => row._id === id);

	test("an admin on the list bans no site admin", async () => {
		seedUsers("admin");
		database.seed(ADMINS, [listed(admin, "admin"), listed(ben, "admin")]);
		const refused = await send("POST", BANS, { ...body, steamId: ben.steamId });
		expect(refused.response.status).toBe(403);
		expect(refused.data.error).toBe("Only an owner bans a site admin");
		expect(accountOf(ben.id)?.banned).toBeUndefined();
		expect(database.documents("renown_staff_bans")).toHaveLength(0);
		expect(database.documents("renown_staff_log")).toHaveLength(0);
		// Everyone else as before.
		const merc = await send("POST", BANS, { ...body, steamId: cal.steamId });
		expect(merc.response.status).toBe(200);
	});

	test("an owner bans a site admin whose row is not an owner's", async () => {
		seedUsers("admin");
		database.seed(ADMINS, [listed(ben, "admin")]);
		const { response } = await send("POST", BANS, {
			...body,
			steamId: ben.steamId,
		});
		expect(response.status).toBe(200);
		expect(accountOf(ben.id)?.banned).toBe(true);
	});

	test("one from a game server does not hold for an owner, and is logged", async () => {
		const fromGame = async (key: string) =>
			(
				await send(
					"POST",
					"/api/game/staff/bans",
					{
						action: "ban",
						key,
						minutes: 0,
						reason: "Example reason",
						server: "teufort-01",
						steamId64: ben.steamId,
					},
					{ authorization: `Bearer ${syncToken}` }
				)
			).data.done;
		seedUsers("admin");
		database.seed("session", [{ _id: "ben-desktop", userId: ben.id }]);
		// Sent again when the answer got lost: one entry.
		expect(await fromGame("teufort-01-example-1")).toBe(false);
		expect(await fromGame("teufort-01-example-1")).toBe(false);
		expect(accountOf(ben.id)?.banned).toBeUndefined();
		expect(database.documents("session")).toHaveLength(1);
		expect(database.documents("renown_staff_bans")).toHaveLength(0);
		const entries = database.documents("renown_staff_log");
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({ action: "ban", from: "game" });
		expect(String(entries[0]?.detail)).toStartWith(
			"Not applied, an owner cannot be banned. Permanent"
		);
		// The list says who is an owner, as for a ban from the staff page.
		database.seed(ADMINS, [listed(ben, "admin")]);
		expect(await fromGame("teufort-01-example-2")).toBe(true);
		expect(accountOf(ben.id)?.banned).toBe(true);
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

	test("a ban typed in game with a long reason is kept, the reason cut", async () => {
		seedSessions();
		const { response } = await send(
			"POST",
			"/api/game/staff/bans",
			{
				action: "ban",
				minutes: 0,
				reason: "Example ".repeat(31),
				server: "teufort-01",
				steamId64: ben.steamId,
			},
			{ authorization: `Bearer ${syncToken}` }
		);
		expect(response.status).toBe(200);
		const [row] = database.documents("renown_staff_bans");
		expect(row?.reason).toBe("Example ".repeat(15));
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
