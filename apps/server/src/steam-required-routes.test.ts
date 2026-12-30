import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
	STEAM_FEATURES,
	STEAM_REQUIRED,
	type SteamFeature,
	steamRequiredFeature,
} from "@renown/game-data";

import {
	request,
	resetRouteInvariants,
	setSession,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";
import { TEST_ORIGIN } from "./test-helpers/route-app";

// R-07: every route that needs Steam answers a signed-in account without
// Steam (an email account) with one shape, 409
// `{ code: "STEAM_REQUIRED", feature, error }`, from steam-required.ts.
// Example data only: the account is made up.

const { setTradingOpen } = await import("./trading/trading-open");

useRenownRoutes();

const EMAIL_ONLY = {
	user: { id: "email-only-merc", name: "Example Email Merc" },
};

interface Call {
	body?: unknown;
	feature: SteamFeature;
	method: "GET" | "POST" | "PUT";
	path: string;
}

const CALLS: Call[] = [
	{ feature: "apply", method: "GET", path: "/api/renown/applications" },
	{
		body: { role: "mod", text: "hello" },
		feature: "apply",
		method: "POST",
		path: "/api/renown/applications",
	},
	{ feature: "backpack", method: "GET", path: "/api/renown/heads" },
	{
		feature: "creators",
		method: "GET",
		path: "/api/renown/creators/submissions",
	},
	{
		body: { link: "https://steamcommunity.com/sharedfiles/filedetails/?id=1" },
		feature: "creators",
		method: "POST",
		path: "/api/renown/creators/submissions",
	},
	{ feature: "backpack", method: "GET", path: "/api/renown/token-claims" },
	{
		body: { claimId: "makegood-262", token: "class:freelance:scout" },
		feature: "backpack",
		method: "POST",
		path: "/api/renown/token-claims",
	},
	{ feature: "locker", method: "GET", path: "/api/renown/cosmetics/me" },
	{
		body: { itemId: "santa-hat" },
		feature: "locker",
		method: "POST",
		path: "/api/renown/cosmetics/buy",
	},
	{
		body: { itemId: null, kind: "hat" },
		feature: "locker",
		method: "PUT",
		path: "/api/renown/cosmetics/equip",
	},
	{
		body: { itemId: "australium-scattergun", worn: false },
		feature: "locker",
		method: "PUT",
		path: "/api/renown/cosmetics/weapon",
	},
	{
		body: { itemId: null, weapon: "scattergun" },
		feature: "locker",
		method: "PUT",
		path: "/api/renown/cosmetics/weapon-sheen",
	},
	{ feature: "loadout", method: "GET", path: "/api/renown/loadout/me" },
	{ feature: "party", method: "GET", path: "/api/renown/party" },
	{
		body: {},
		feature: "party",
		method: "POST",
		path: "/api/renown/party/create",
	},
	{
		feature: "private-server",
		method: "GET",
		path: "/api/renown/private-server",
	},
	{ feature: "queue", method: "GET", path: "/api/renown/queue" },
	{
		feature: "matchmaking",
		method: "GET",
		path: "/api/renown/matchmaking-settings",
	},
	{ feature: "daily-duty", method: "GET", path: "/api/renown/daily-duty" },
	{ feature: "birthday", method: "GET", path: "/api/renown/birthday" },
	{
		body: { rewardId: "level-1" },
		feature: "season-pass",
		method: "POST",
		path: "/api/renown/season-pass/claim",
	},
	{ feature: "trades", method: "GET", path: "/api/renown/trades" },
	{ feature: "surges", method: "GET", path: "/api/renown/surges/remind" },
	{ feature: "picks", method: "GET", path: "/api/renown/pick" },
	{
		body: { contractId: "season-kill-feed" },
		feature: "reroll",
		method: "POST",
		path: "/api/renown/contracts/reroll",
	},
	{
		body: { contractId: "season-kill-feed", tracked: true },
		feature: "track",
		method: "POST",
		path: "/api/renown/contracts/track",
	},
	{
		body: { optionId: "yes" },
		feature: "vote",
		method: "POST",
		path: "/api/renown/community-goals/example-goal/vote",
	},
	{
		body: { rating: "good" },
		feature: "rating",
		method: "PUT",
		path: "/api/renown/ratings/maps/mvm_rottenburg",
	},
	{
		body: { text: "hello" },
		feature: "chat",
		method: "POST",
		path: "/api/renown/chat",
	},
];

async function call({ body, method, path }: Call): Promise<Response> {
	return await request(path, {
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
		headers: { "content-type": "application/json", origin: TEST_ORIGIN },
		method,
	});
}

describe("Steam-required answer", () => {
	beforeEach(() => {
		resetRouteInvariants();
		setSession(EMAIL_ONLY);
		// Switched off, the trade routes answer 404 to everybody.
		testEnv.RENOWN_TRADING = "on";
	});
	afterAll(() => {
		testEnv.RENOWN_TRADING = "off";
		setTradingOpen(false);
	});

	for (const entry of CALLS) {
		test(`${entry.method} ${entry.path} answers STEAM_REQUIRED for ${entry.feature}`, async () => {
			const response = await call(entry);
			const body = (await response.json()) as Record<string, unknown>;
			expect(response.status).toBe(409);
			expect(body).toMatchObject({
				code: STEAM_REQUIRED,
				error: `Link your Steam account to use ${STEAM_FEATURES[entry.feature]}.`,
				feature: entry.feature,
			});
			expect(steamRequiredFeature(response.status, body)).toBe(entry.feature);
			expect(response.headers.get("cache-control")).toContain("no-store");
		});
	}

	test("every feature has a route that answers with it", () => {
		const covered = new Set(CALLS.map((entry) => entry.feature));
		expect([...covered].sort() as string[]).toEqual(
			Object.keys(STEAM_FEATURES).sort()
		);
	});

	test("a guest still gets the sign-in answer, not STEAM_REQUIRED", async () => {
		setSession(null);
		const answers = await Promise.all(CALLS.map((entry) => call(entry)));
		expect(answers.map((response) => response.status)).toEqual(
			CALLS.map(() => 401)
		);
		const bodies = (await Promise.all(
			answers.map((response) => response.json())
		)) as Record<string, unknown>[];
		expect(bodies.filter((body) => body.code !== undefined)).toEqual([]);
	});
});
