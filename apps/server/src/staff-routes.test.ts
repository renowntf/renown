import { describe, expect, test } from "bun:test";
import { parseStaffAnswer, STAFF_SYNC_STALE_MS } from "@renown/game-data";

import {
	admin,
	advance,
	ben,
	cal,
	database,
	mod,
	request,
	send,
	signIn,
	START,
	syncToken,
	useChatRoutes,
} from "./chat-routes-harness";

// Example data only: the names, Steam IDs and reasons below are made up.

useChatRoutes();

const GAME = { authorization: `Bearer ${syncToken}` };
/** A Steam ID no account signed in with. */
const STRANGER = "76561198000009500";

const ADMIN_ROUTES: readonly {
	body?: unknown;
	method: "DELETE" | "GET" | "POST";
	path: string;
}[] = [
	{ method: "GET", path: "/api/renown/admin/staff" },
	{
		body: {
			flags: "bcejk",
			immunity: 50,
			name: "Example Mod",
			role: "moderator",
			servers: ["*"],
			steamId: cal.steamId,
		},
		method: "POST",
		path: "/api/renown/admin/staff/admins",
	},
	{ method: "DELETE", path: `/api/renown/admin/staff/admins/${cal.steamId}` },
	{
		body: {
			minutes: 60,
			reason: "Cheating",
			servers: ["*"],
			steamId: STRANGER,
		},
		method: "POST",
		path: "/api/renown/admin/staff/bans",
	},
	{ method: "DELETE", path: `/api/renown/admin/staff/bans/${STRANGER}` },
];

function call(route: (typeof ADMIN_ROUTES)[number]): Promise<Response> {
	return request(route.path, {
		...(route.body === undefined ? {} : { body: JSON.stringify(route.body) }),
		headers: { "content-type": "application/json" },
		method: route.method,
	});
}

async function staffView() {
	const response = await request("/api/renown/admin/staff");
	expect(response.status).toBe(200);
	const answer = parseStaffAnswer(await response.json());
	if (!answer) {
		throw new Error("The staff view's answer has the wrong shape");
	}
	return answer;
}

function seedUsers(): void {
	database.seed("user", [
		{ _id: admin.id, name: admin.name, role: "admin" },
		{ _id: ben.id, name: ben.name, role: "user" },
		{ _id: cal.id, name: cal.name, role: "user" },
	]);
}

function signInAdmin(): void {
	seedUsers();
	signIn(admin, "admin");
}

async function gameStaff(server: string, headers: Record<string, string> = {}) {
	return await request(`/api/game/staff?server=${server}`, {
		headers: { ...GAME, ...headers },
	});
}

describe("Staff: who may", () => {
	test("every staff route answers 403 signed out and for a non-admin", async () => {
		for (const role of [undefined, "mod", "user"] as const) {
			if (role === undefined) {
				signIn(null);
			} else {
				signIn(mod, role);
			}
			for (const route of ADMIN_ROUTES) {
				const response = await call(route);
				expect(`${role} ${route.method} ${route.path} ${response.status}`).toBe(
					`${role} ${route.method} ${route.path} 403`
				);
			}
		}
		expect(database.documents("renown_staff_admins")).toHaveLength(0);
		expect(database.documents("renown_staff_bans")).toHaveLength(0);
	});

	test("a write from another site is refused", async () => {
		signInAdmin();
		const { response } = await send(
			"POST",
			"/api/renown/admin/staff/bans",
			{ minutes: 60, reason: "Cheating", servers: ["*"], steamId: STRANGER },
			{ origin: "https://example.com" }
		);
		expect(response.status).toBe(403);
		expect(database.documents("renown_staff_bans")).toHaveLength(0);
	});
});

describe("Staff: admins", () => {
	test("adds, edits and removes an admin, and logs each", async () => {
		signInAdmin();
		const added = await send("POST", "/api/renown/admin/staff/admins", {
			flags: "kjecb",
			immunity: 50,
			name: "  Example   Mod ",
			role: "moderator",
			servers: ["teufort-01"],
			steamId: cal.steamId,
		});
		expect(added.response.status).toBe(200);
		let view = await staffView();
		const listed = view.admins.find((entry) => entry.steamId === cal.steamId);
		expect(listed).toMatchObject({
			addedBy: admin.name,
			flags: "bcejk",
			name: "Example Mod",
			role: "moderator",
			servers: ["teufort-01"],
			source: "list",
		});
		// The site's own admin is listed too, from the account's role.
		expect(
			view.admins.find((entry) => entry.steamId === admin.steamId)
		).toMatchObject({ role: "owner", servers: ["*"], source: "site" });

		advance(1000);
		const edited = await send("POST", "/api/renown/admin/staff/admins", {
			flags: "z",
			immunity: 100,
			name: "Example Mod",
			role: "owner",
			servers: ["*"],
			steamId: cal.steamId,
		});
		expect(edited.response.status).toBe(200);
		view = await staffView();
		expect(
			view.admins.find((entry) => entry.steamId === cal.steamId)
		).toMatchObject({
			flags: "z",
			immunity: 100,
			role: "owner",
			servers: ["*"],
		});

		advance(1000);
		const removed = await send(
			"DELETE",
			`/api/renown/admin/staff/admins/${cal.steamId}`
		);
		expect(removed.response.status).toBe(200);
		view = await staffView();
		expect(view.admins.some((entry) => entry.steamId === cal.steamId)).toBe(
			false
		);
		expect(view.log.map((entry) => entry.action)).toEqual([
			"admin-remove",
			"admin-edit",
			"admin-add",
		]);
	});

	test("refuses bad flags, an unknown server and a missing admin", async () => {
		signInAdmin();
		const base = {
			flags: "bcejk",
			immunity: 50,
			name: "Example Mod",
			role: "moderator",
			servers: ["*"],
			steamId: cal.steamId,
		};
		const badFlags = await send("POST", "/api/renown/admin/staff/admins", {
			...base,
			flags: "b;c",
		});
		expect(badFlags.response.status).toBe(400);
		const badServer = await send("POST", "/api/renown/admin/staff/admins", {
			...base,
			servers: ["not-a-server"],
		});
		expect(badServer.response.status).toBe(400);
		const badSteam = await send("POST", "/api/renown/admin/staff/admins", {
			...base,
			steamId: "12345",
		});
		expect(badSteam.response.status).toBe(400);
		const missing = await send(
			"DELETE",
			`/api/renown/admin/staff/admins/${ben.steamId}`
		);
		expect(missing.response.status).toBe(404);
		expect(database.documents("renown_staff_admins")).toHaveLength(0);
	});
});

describe("Staff: bans", () => {
	test("a ban on every server also bans the account, and unban lifts both", async () => {
		signInAdmin();
		const banned = await send("POST", "/api/renown/admin/staff/bans", {
			minutes: 60,
			reason: "Cheating",
			servers: ["*"],
			steamId: ben.steamId,
		});
		expect(banned.response.status).toBe(200);
		const user = database.documents("user").find((row) => row._id === ben.id);
		expect(user?.banned).toBe(true);
		expect(user?.banReason).toBe("Cheating");
		expect((user?.banExpires as Date | undefined)?.getTime()).toBe(
			START + 3_600_000
		);
		const view = await staffView();
		expect(view.bans[0]).toMatchObject({
			by: admin.name,
			name: ben.name,
			reason: "Cheating",
			servers: ["*"],
			source: "web",
			steamId: ben.steamId,
		});

		const lifted = await send(
			"DELETE",
			`/api/renown/admin/staff/bans/${ben.steamId}`
		);
		expect(lifted.response.status).toBe(200);
		const after = database.documents("user").find((row) => row._id === ben.id);
		expect(after?.banned).toBe(false);
		expect(after?.banReason).toBeNull();
		expect((await staffView()).bans).toHaveLength(0);
	});

	test("a Steam ID with no account still gets a ban row", async () => {
		signInAdmin();
		const banned = await send("POST", "/api/renown/admin/staff/bans", {
			minutes: null,
			name: "Example Stranger",
			reason: "Cheating",
			servers: ["expeditions-01"],
			steamId: STRANGER,
		});
		expect(banned.response.status).toBe(200);
		const [ban] = (await staffView()).bans;
		expect(ban).toMatchObject({
			expiresAt: null,
			name: "Example Stranger",
			servers: ["expeditions-01"],
			steamId: STRANGER,
		});
	});

	test("refuses banning yourself, no reason, and lifting a missing ban", async () => {
		signInAdmin();
		const self = await send("POST", "/api/renown/admin/staff/bans", {
			minutes: 60,
			reason: "Testing",
			servers: ["*"],
			steamId: admin.steamId,
		});
		expect(self.response.status).toBe(400);
		const noReason = await send("POST", "/api/renown/admin/staff/bans", {
			minutes: 60,
			reason: "   ",
			servers: ["*"],
			steamId: STRANGER,
		});
		expect(noReason.response.status).toBe(400);
		const missing = await send(
			"DELETE",
			`/api/renown/admin/staff/bans/${STRANGER}`
		);
		expect(missing.response.status).toBe(404);
	});

	test("an expired ban is not listed", async () => {
		signInAdmin();
		await send("POST", "/api/renown/admin/staff/bans", {
			minutes: 60,
			reason: "Cheating",
			servers: ["*"],
			steamId: STRANGER,
		});
		advance(3_600_001);
		expect((await staffView()).bans).toHaveLength(0);
	});
});

describe("Staff: game servers", () => {
	test("a wrong token gets 503 and an unknown server 403", async () => {
		const wrong = await request("/api/game/staff?server=teufort-01", {
			headers: { authorization: "Bearer wrong" },
		});
		expect(wrong.status).toBe(503);
		const unknown = await gameStaff("not-a-server");
		expect(unknown.status).toBe(403);
		expect(database.documents("renown_staff_sync")).toHaveLength(0);
	});

	test("each server gets its admins and bans, with an ETag and 304", async () => {
		signInAdmin();
		await send("POST", "/api/renown/admin/staff/admins", {
			flags: "bcejk",
			immunity: 50,
			name: "Example Mod",
			role: "moderator",
			servers: ["expeditions-01"],
			steamId: cal.steamId,
		});
		await send("POST", "/api/renown/admin/staff/bans", {
			minutes: null,
			reason: "Cheating",
			servers: ["teufort-01"],
			steamId: STRANGER,
		});

		const teufort = await gameStaff("teufort-01");
		expect(teufort.status).toBe(200);
		const body = (await teufort.json()) as {
			admins: { steamId64: string }[];
			bans: {
				expiresAt: number | null;
				reason: string;
				servers: string[];
				steamId64: string;
			}[];
			refreshSeconds: number;
			version: string;
		};
		expect(body.admins.map((entry) => entry.steamId64)).toEqual([
			admin.steamId,
		]);
		expect(body.bans).toEqual([
			{
				expiresAt: null,
				reason: "Cheating",
				servers: ["teufort-01"],
				steamId64: STRANGER,
			},
		]);
		expect(teufort.headers.get("etag")).toBe(`"${body.version}"`);

		const expeditions = await (await gameStaff("expeditions-01")).json();
		expect(
			(expeditions as { admins: { steamId64: string }[] }).admins
				.map((entry) => entry.steamId64)
				.sort()
		).toEqual([admin.steamId, cal.steamId].sort());
		expect((expeditions as { bans: unknown[] }).bans).toHaveLength(0);

		const same = await gameStaff("teufort-01", {
			"if-none-match": `"${body.version}"`,
		});
		expect(same.status).toBe(304);
		expect(await same.text()).toBe("");
	});

	test("the staff page shows when each server last synced", async () => {
		signInAdmin();
		let view = await staffView();
		expect(view.servers.map((server) => server.id)).toEqual([
			"expeditions-01",
			"teufort-01",
		]);
		expect(view.servers.every((server) => server.stale)).toBe(true);

		await gameStaff("teufort-01");
		view = await staffView();
		const teufort = view.servers.find((server) => server.id === "teufort-01");
		expect(teufort).toMatchObject({
			lastSyncAt: new Date(START).toISOString(),
			stale: false,
		});
		advance(STAFF_SYNC_STALE_MS + 1);
		view = await staffView();
		expect(
			view.servers.find((server) => server.id === "teufort-01")?.stale
		).toBe(true);
	});

	test("a ban and unban typed in game land on the site", async () => {
		seedUsers();
		const banned = await send(
			"POST",
			"/api/game/staff/bans",
			{
				action: "ban",
				bySteamId64: admin.steamId,
				minutes: 0,
				reason: "Aimbot",
				server: "teufort-01",
				steamId64: ben.steamId,
			},
			GAME
		);
		expect(banned.response.status).toBe(200);
		const user = database.documents("user").find((row) => row._id === ben.id);
		expect(user?.banned).toBe(true);
		expect(user?.banExpires).toBeNull();
		const row = database
			.documents("renown_staff_bans")
			.find((entry) => entry._id === ben.steamId);
		expect(row).toMatchObject({
			reason: "Aimbot",
			servers: ["*"],
			source: "game",
		});
		expect((row?.by as { name: string } | undefined)?.name).toBe(admin.name);

		const lifted = await send(
			"POST",
			"/api/game/staff/bans",
			{ action: "unban", steamId64: ben.steamId },
			GAME
		);
		expect(lifted.response.status).toBe(200);
		expect(database.documents("renown_staff_bans")).toHaveLength(0);
		expect(
			database.documents("user").find((entry) => entry._id === ben.id)?.banned
		).toBe(false);
		const log = database.documents("renown_staff_log");
		expect(log.map((entry) => entry.from)).toEqual(["game", "game"]);
		expect(log.map((entry) => (entry.by as { name: string }).name)).toEqual([
			admin.name,
			"Server console",
		]);
	});

	test("a game ban without the token is refused", async () => {
		const { response } = await send("POST", "/api/game/staff/bans", {
			action: "ban",
			steamId64: ben.steamId,
		});
		expect(response.status).toBe(503);
		expect(database.documents("renown_staff_bans")).toHaveLength(0);
	});

	test("a site ban reaches every server", async () => {
		database.seed("user", [
			{
				_id: ben.id,
				banExpires: null,
				banReason: "Spam",
				banned: true,
				name: ben.name,
			},
		]);
		const body = (await (await gameStaff("expeditions-01")).json()) as {
			bans: {
				expiresAt: number | null;
				reason: string;
				servers: string[];
				steamId64: string;
			}[];
		};
		expect(body.bans).toEqual([
			{
				expiresAt: null,
				reason: "Spam",
				servers: ["*"],
				steamId64: ben.steamId,
			},
		]);
	});
});
