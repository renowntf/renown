import { afterEach, describe, expect, test } from "bun:test";
import { CONFIRM_QUIET_MS } from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	database,
	downCollections,
	heartbeat,
	mod,
	request,
	START,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";
import { EXCLUDED_ROUTES } from "./openapi/excluded";
import {
	clearNotice,
	seedApp,
	seedPasskey,
	setNotice,
	signInStaff,
	stepLog,
} from "./test-helpers/staff-session";

// The second step in front of the admin routes: which session gets in, when
// it is asked again, and that players and game servers never notice. Example
// data only: every name and Steam ID is made up.

useChatRoutes();
afterEach(clearNotice);

const DAY = 86_400_000;

/** Every staff route the app has: openapi-routes.test.ts keeps the list whole. */
const ADMIN_ROUTES = EXCLUDED_ROUTES.filter(
	(route) => route.reason === "admin"
).map(({ method, path }) => ({
	method: method.toUpperCase(),
	path: path
		.replace(":steamId", ada.steamId)
		.replace(":number", "1")
		.replace(/:\w+/g, "example-1"),
}));

/** What each staff route answers: its status and the step it asks for. */
async function answers(): Promise<string[]> {
	const lines: string[] = [];
	for (const { method, path } of ADMIN_ROUTES) {
		const response = await request(path, {
			...(method === "GET" ? {} : { body: "{}" }),
			headers: { "content-type": "application/json" },
			method,
		});
		const body = (await response.json()) as { code?: string };
		lines.push(`${method} ${path} ${response.status} ${body.code}`);
	}
	return lines;
}

const all = (answer: string) =>
	ADMIN_ROUTES.map(({ method, path }) => `${method} ${path} ${answer}`);

const me = async () => {
	const response = await request("/api/renown/admin/me");
	return {
		body: (await response.json()) as Record<string, unknown>,
		status: response.status,
	};
};

const saveConfig = () => send("POST", "/api/renown/admin/config", {});

describe("Second step: the door", () => {
	test("after the notice, no staff route opens without two-step sign-in", async () => {
		expect(ADMIN_ROUTES.length).toBeGreaterThan(40);
		setNotice(START - 4 * DAY, START - DAY);
		signInStaff("admin");
		expect(await answers()).toEqual(all("403 second_step_setup"));
		signInStaff("mod");
		expect((await me()).body.code).toBe("second_step_setup");
		expect(database.documents("renown_game_config")).toHaveLength(0);
	});

	test("with it set up, no staff route opens until this session passed it", async () => {
		seedApp(admin.id);
		signInStaff("admin");
		// Also before any notice: whoever set it up is protected at once.
		expect(await answers()).toEqual(all("403 second_step_needed"));

		signInStaff("admin", new Date(START));
		expect((await me()).status).toBe(200);
	});

	test("a passkey counts, an authenticator without its first code does not", async () => {
		setNotice(START - 4 * DAY, START - DAY);
		seedApp(admin.id, false);
		signInStaff("admin");
		expect((await me()).body.code).toBe("second_step_setup");
		seedPasskey(admin.id);
		expect((await me()).body.code).toBe("second_step_needed");
	});

	test("a merc and a guest get the old answer, with no word about two-step", async () => {
		setNotice(START - 4 * DAY, START - DAY);
		signIn(ada, "user");
		expect(await me()).toEqual({
			body: { error: "Admin role required" },
			status: 403,
		});
		signIn(null);
		expect((await me()).body).toEqual({ error: "Admin role required" });
	});

	test("during the notice staff get in and read the day it ends", async () => {
		setNotice(START - DAY, START + 2 * DAY);
		signInStaff("mod");
		const answer = await me();
		expect(answer.status).toBe(200);
		expect(answer.body.setUpBy).toBe(new Date(START + 2 * DAY).toISOString());
		advance(2 * DAY);
		expect((await me()).status).toBe(403);
	});

	test("a mod made after the notice began sets it up first", async () => {
		setNotice(START - DAY, START + 2 * DAY);
		database.seed("renown_staff_role_log", [
			{
				_id: "grant-1",
				action: "grant_mod",
				at: new Date(START - DAY / 2),
				by: { id: admin.id, name: admin.name },
				target: { id: mod.id, name: mod.name },
			},
		]);
		signInStaff("mod");
		expect((await me()).body.code).toBe("second_step_setup");
	});

	test("nobody gets in while it can't be checked", async () => {
		downCollections.add("twoFactor");
		signInStaff("admin");
		expect((await me()).status).toBe(503);
	});
});

describe("Second step: critical actions", () => {
	test("one confirmation covers them for 30 minutes, reads never ask", async () => {
		seedApp(admin.id);
		signInStaff("admin", new Date(START));
		expect((await saveConfig()).response.status).toBe(202);
		advance(CONFIRM_QUIET_MS);
		expect((await saveConfig()).response.status).toBe(202);
		expect(stepLog()).toEqual([
			"critical POST /api/renown/admin/config",
			"critical POST /api/renown/admin/config",
		]);

		advance(1);
		const asked = await saveConfig();
		expect(asked.response.status).toBe(403);
		expect(asked.data).toEqual({
			code: "confirm_it_is_you",
			error: "Confirm it's you to do this",
		});
		expect((await request("/api/renown/admin/config")).status).toBe(200);

		signInStaff("admin", new Date(START + CONFIRM_QUIET_MS));
		expect((await saveConfig()).response.status).toBe(202);
	});

	test("game settings, servers, surges, rotations and the player export ask", async () => {
		seedApp(admin.id);
		signInStaff("admin", new Date(START - CONFIRM_QUIET_MS - 1));
		for (const [method, path] of [
			["POST", "/api/renown/admin/config"],
			["POST", "/api/renown/admin/tunables"],
			["POST", "/api/renown/admin/fleet"],
			["POST", "/api/renown/admin/rotations"],
			["POST", "/api/renown/admin/servers/teufort-01/access"],
			["POST", "/api/renown/admin/surges/start"],
			["PUT", "/api/renown/admin/surges/config"],
			["POST", "/api/renown/admin/surges/example-1/cancel"],
			["GET", "/api/renown/admin/enlistments?format=csv"],
		] as const) {
			const response = await request(path, {
				...(method === "GET" ? {} : { body: "{}" }),
				headers: { "content-type": "application/json" },
				method,
			});
			const { code } = (await response.json()) as { code?: string };
			expect(`${method} ${path} ${code}`).toBe(
				`${method} ${path} confirm_it_is_you`
			);
		}
	});
});

describe("Second step: who it leaves alone", () => {
	test("game servers keep working with their own key", async () => {
		setNotice(START - 4 * DAY, START - DAY);
		signIn(null);
		expect((await heartbeat()).status).toBeLessThan(300);
	});

	test("players use the site without it", async () => {
		setNotice(START - 4 * DAY, START - DAY);
		signIn(ada, "user");
		const said = await send("POST", "/api/renown/chat", { text: "Hello" });
		expect(said.response.status).toBe(201);
	});
});
