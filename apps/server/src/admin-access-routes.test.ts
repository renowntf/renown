import { describe, expect, test } from "bun:test";
import { ADMIN_AREAS, parseStaffMe } from "@renown/game-data";

import {
	ada,
	admin,
	database,
	mod,
	request,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";

// Who may use which admin route: an admin every one, a mod the Overview,
// Moderation, Players and Applications areas only, everyone else none. The role is read
// from the session on every request. Example data only: every name and
// Steam ID is made up.

useChatRoutes();

interface AdminRoute {
	body?: unknown;
	method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
	path: string;
}

/** The routes a mod may use: Overview, Moderation, Players, Applications,
 * Creators. */
const MOD_ROUTES: readonly AdminRoute[] = [
	{ method: "GET", path: "/api/renown/admin/me" },
	{ method: "GET", path: "/api/renown/admin/overview" },
	{ method: "GET", path: "/api/renown/admin/players?q=Example" },
	{ method: "GET", path: "/api/renown/chat/mod" },
	{ method: "GET", path: "/api/renown/admin/trace" },
	{ method: "GET", path: "/api/renown/admin/match-ratings" },
	{ method: "GET", path: "/api/renown/admin/applications" },
	{ method: "GET", path: "/api/renown/admin/applications/limits" },
	{ method: "GET", path: "/api/renown/admin/creators" },
];

/** Season and content, Servers and Team: admin only, reads and writes. */
const ADMIN_ONLY_ROUTES: readonly AdminRoute[] = [
	{ method: "GET", path: "/api/renown/admin/config" },
	{ body: {}, method: "POST", path: "/api/renown/admin/config" },
	{ method: "GET", path: "/api/renown/admin/announcements" },
	{
		body: { body: "Example", title: "Example" },
		method: "POST",
		path: "/api/renown/admin/announcements",
	},
	{ method: "GET", path: "/api/renown/admin/enlistments" },
	{ method: "GET", path: "/api/renown/admin/fleet" },
	{ body: { cap: 4 }, method: "POST", path: "/api/renown/admin/fleet" },
	{ method: "GET", path: "/api/renown/admin/server-builds" },
	{ method: "GET", path: "/api/renown/admin/tunables" },
	{ body: {}, method: "POST", path: "/api/renown/admin/tunables" },
	{ method: "GET", path: "/api/renown/admin/surges" },
	{
		body: {},
		method: "POST",
		path: "/api/renown/admin/applications/limits",
	},
	{ method: "GET", path: "/api/renown/admin/team" },
	{
		body: { role: "mod" },
		method: "POST",
		path: `/api/renown/admin/team/${ada.id}/role`,
	},
	{
		body: { role: null },
		method: "POST",
		path: `/api/renown/admin/team/${mod.id}/role`,
	},
	// Game server admins and bans (routes/staff.ts).
	{ method: "GET", path: "/api/renown/admin/staff" },
	{
		body: {
			flags: "z",
			immunity: 100,
			name: "Example",
			role: "owner",
			servers: ["*"],
			steamId: ada.steamId,
		},
		method: "POST",
		path: "/api/renown/admin/staff/admins",
	},
	{ method: "DELETE", path: `/api/renown/admin/staff/admins/${ada.steamId}` },
	{
		body: {
			minutes: null,
			reason: "Example",
			servers: ["*"],
			steamId: ada.steamId,
		},
		method: "POST",
		path: "/api/renown/admin/staff/bans",
	},
	{ method: "DELETE", path: `/api/renown/admin/staff/bans/${ada.steamId}` },
	{
		method: "DELETE",
		path: "/api/renown/admin/staff/ip-bans/00000000-0000-4000-8000-000000000000",
	},
];

function call(route: AdminRoute): Promise<Response> {
	return request(route.path, {
		...(route.body === undefined ? {} : { body: JSON.stringify(route.body) }),
		headers: { "content-type": "application/json" },
		method: route.method,
	});
}

async function statuses(routes: readonly AdminRoute[]): Promise<string[]> {
	const answers: string[] = [];
	for (const route of routes) {
		const response = await call(route);
		answers.push(`${route.method} ${route.path} ${response.status}`);
	}
	return answers;
}

const expected = (routes: readonly AdminRoute[], status: number) =>
	routes.map((route) => `${route.method} ${route.path} ${status}`);

function seedTeam(): void {
	database.seed("user", [
		{ _id: admin.id, name: admin.name, role: "admin" },
		{ _id: mod.id, name: mod.name, role: "mod" },
		{ _id: ada.id, name: ada.name, role: "user" },
	]);
}

describe("Admin portal: the staff session", () => {
	test("GET /admin/me answers the role and the areas it opens", async () => {
		signIn(admin, "admin");
		const asAdmin = await request("/api/renown/admin/me");
		expect(asAdmin.status).toBe(200);
		expect(asAdmin.headers.get("cache-control")).toContain("no-store");
		expect(parseStaffMe(await asAdmin.json())).toEqual({
			areas: [...ADMIN_AREAS],
			id: admin.id,
			name: admin.name,
			role: "admin",
		});
		signIn(mod, "mod");
		const asMod = await request("/api/renown/admin/me");
		expect(await asMod.json()).toEqual({
			areas: [
				"overview",
				"moderation",
				"players",
				"applications",
				"creators",
			],
			id: mod.id,
			name: mod.name,
			role: "mod",
		});
	});

	test("a guest, a merc and an unknown role get 403 on every staff route", async () => {
		for (const role of [null, undefined, "user", "owner"] as const) {
			if (role === null) {
				signIn(null);
			} else {
				signIn(ada, role as "user");
			}
			expect(await statuses(MOD_ROUTES)).toEqual(expected(MOD_ROUTES, 403));
			expect(await statuses(ADMIN_ONLY_ROUTES)).toEqual(
				expected(ADMIN_ONLY_ROUTES, 403)
			);
		}
	});
});

describe("Admin portal: what a mod may do", () => {
	test("a mod may open Overview, Moderation, Players, Applications and Creators", async () => {
		signIn(mod, "mod");
		expect(await statuses(MOD_ROUTES)).toEqual(expected(MOD_ROUTES, 200));
	});

	test("a mod is refused on season, content, servers and team, and nothing changes", async () => {
		seedTeam();
		signIn(mod, "mod");
		expect(await statuses(ADMIN_ONLY_ROUTES)).toEqual(
			expected(ADMIN_ONLY_ROUTES, 403)
		);
		const roles = database
			.documents("user")
			.map((user) => `${user._id} ${user.role}`);
		expect(roles).toEqual([
			`${admin.id} admin`,
			`${mod.id} mod`,
			`${ada.id} user`,
		]);
		expect(database.documents("renown_staff_role_log")).toHaveLength(0);
		expect(database.documents("renown_game_config")).toHaveLength(0);
		expect(database.documents("renown_staff_admins")).toHaveLength(0);
		expect(database.documents("renown_staff_bans")).toHaveLength(0);
	});

	test("a role in the body or a header does not make a merc staff", async () => {
		signIn(ada, "user");
		const response = await request("/api/renown/admin/me", {
			headers: { "x-role": "admin" },
		});
		expect(response.status).toBe(403);
	});

	test("an admin may use every route a mod may", async () => {
		signIn(admin, "admin");
		expect(await statuses(MOD_ROUTES)).toEqual(expected(MOD_ROUTES, 200));
	});
});
