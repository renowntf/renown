import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { CONFIRM_QUIET_MS } from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	database,
	downCollections,
	heartbeat,
	request,
	START,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";
import { EXCLUDED_ROUTES } from "./openapi/excluded";
import { testEnv } from "./renown-routes-harness";
import {
	seedApp,
	seedPasskey,
	signInStaff,
	stepLog,
} from "./test-helpers/staff-session";

// The second step in front of the admin routes: which session gets in, when
// it is asked again, and that players and game servers never notice. Example
// data only: every name and Steam ID is made up.

useChatRoutes();

// The trade routes answer everybody 404 while trading is off.
const { setTradingOpen } = await import("./trading/trading-open");
beforeAll(() => {
	testEnv.RENOWN_TRADING = "on";
});
afterAll(() => {
	testEnv.RENOWN_TRADING = "off";
	setTradingOpen(false);
});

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

/** A save from a page that read the settings just now. */
const saveConfig = () =>
	send("POST", "/api/renown/admin/config", {
		version: database.documents("renown_game_config")[0]?.updatedAt ?? null,
	});

describe("Second step: the door", () => {
	test("no staff route opens without two-step sign-in", async () => {
		expect(ADMIN_ROUTES.length).toBeGreaterThan(40);
		signInStaff("admin");
		expect(await answers()).toEqual(all("403 second_step_setup"));
		signInStaff("mod");
		expect((await me()).body.code).toBe("second_step_setup");
		expect(database.documents("renown_game_config")).toHaveLength(0);
	});

	test("with it set up, no staff route opens until this session passed it", async () => {
		seedApp(admin.id);
		signInStaff("admin");
		expect(await answers()).toEqual(all("403 second_step_needed"));

		signInStaff("admin", new Date(START));
		expect((await me()).status).toBe(200);
	});

	test("a passkey counts, an authenticator without its first code does not", async () => {
		seedApp(admin.id, false);
		signInStaff("admin");
		expect((await me()).body.code).toBe("second_step_setup");
		seedPasskey(admin.id);
		expect((await me()).body.code).toBe("second_step_needed");
	});

	test("a merc and a guest get the old answer, with no word about two-step", async () => {
		signIn(ada, "user");
		expect(await me()).toEqual({
			body: { error: "Admin role required" },
			status: 403,
		});
		signIn(null);
		expect((await me()).body).toEqual({ error: "Admin role required" });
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
		signIn(null);
		expect((await heartbeat()).status).toBeLessThan(300);
	});

	test("players use the site without it", async () => {
		signIn(ada, "user");
		const said = await send("POST", "/api/renown/chat", { text: "Hello" });
		expect(said.response.status).toBe(201);
	});
});
