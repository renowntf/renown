import { beforeEach, describe, expect, test } from "bun:test";

import {
	database,
	defaultPayload,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { TEST_ORIGIN } from "./test-helpers/route-app";
import { MAKEGOOD_262, TOKEN_GRANTS, tokenGrantId } from "./token-grants-model";

// The Freelance token a merc picks in the backpack for the ones they lost
// (#269): claimed once, and handed to a game server once. Example data only.

useRenownRoutes();

const { steamId } = defaultPayload;
const HOME = "teufort-01";
const AWAY = "expeditions-01";
const PATH = "/api/renown/token-claims";
const SCOUT = "class:freelance:scout";
const MELEE = "weapon:freelance:melee";
const CLAIMED = { claimId: MAKEGOOD_262, token: SCOUT, tokens: { [SCOUT]: 1 } };

function giveClaim(): void {
	database.seed(TOKEN_GRANTS, [
		{
			_id: tokenGrantId(steamId, MAKEGOOD_262),
			announcedAt: null,
			announcedBy: null,
			claimedAt: null,
			createdAt: new Date("2026-12-30T12:00:00Z"),
			grantId: MAKEGOOD_262,
			steamId,
			token: null,
		},
	]);
}

const claim = (token: string, claimId = MAKEGOOD_262) =>
	postJson(PATH, { claimId, token }, { origin: TEST_ORIGIN });

async function waiting(): Promise<unknown> {
	const response = await request(PATH);
	expect(response.status).toBe(200);
	return ((await response.json()) as { claims: unknown }).claims;
}

/** The tokens the site shows the merc. */
async function shownTokens(): Promise<Record<string, number>> {
	const response = await request("/api/renown/profile");
	expect(response.status).toBe(200);
	return ((await response.json()) as { tokens: Record<string, number> }).tokens;
}

let sequence = 0;

/** A sync of a game server that holds these tokens of the merc. */
async function sync(
	serverId: string,
	tokens: Record<string, number>,
	plugin: Record<string, string>
): Promise<{ payoutId?: string; tokenGrants: unknown[] }> {
	sequence += 1;
	const response = await postJson(
		"/api/renown/server-sync",
		{
			...makePayload({
				contracts: [],
				inventory: { equippedSpell: null, spellTokens: {}, tokens },
				sequence,
				serverId,
				stats: {},
			}),
			run: undefined,
		},
		{ authorization: `Bearer ${syncToken}`, ...plugin }
	);
	expect(response.status).toBe(202);
	return (await response.json()) as {
		payoutId?: string;
		tokenGrants: unknown[];
	};
}

/** The headers of a plugin that can pay tokens, and the last id it paid. */
const paid = (payoutId?: string) => ({
	"X-Renown-Payouts": payoutId ?? "none",
	"X-Renown-Token-Grants": "1",
});
const NEWS = [{ id: MAKEGOOD_262, token: SCOUT }];

describe("a token claim", () => {
	beforeEach(() => {
		resetRouteInvariants();
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "merc-1" },
		]);
		setSession({ user: { id: "merc-1", name: "Example merc" } });
	});

	test("waits until the merc picks a token, which they have at once", async () => {
		giveClaim();
		expect(await waiting()).toEqual([{ id: MAKEGOOD_262 }]);
		const answer = await claim(SCOUT);
		expect(answer.status).toBe(200);
		expect(await answer.json()).toEqual(CLAIMED);
		expect(await waiting()).toEqual([]);
		expect(await shownTokens()).toEqual({ [SCOUT]: 1 });
	});

	test("sent again, also for another token, answers the first pick", async () => {
		giveClaim();
		await claim(SCOUT);
		const again = await claim(MELEE);
		expect(again.status).toBe(200);
		expect(await again.json()).toEqual(CLAIMED);
	});

	test("two at the same time give one token", async () => {
		giveClaim();
		const answers = await Promise.all([claim(SCOUT), claim(MELEE)]);
		const [first, second] = await Promise.all(
			answers.map(
				async (answer) =>
					(await answer.json()) as {
						token: string;
						tokens: Record<string, number>;
					}
			)
		);
		expect(first?.token).toBe(second?.token ?? "");
		expect(await shownTokens()).toEqual({ [first?.token ?? ""]: 1 });
	});

	test("a wrong token name is refused, and the claim still waits", async () => {
		giveClaim();
		for (const token of ["class:mercenary:scout", "class:freelance:x", ""]) {
			const answer = await claim(token);
			expect(answer.status).toBe(400);
			expect(await answer.json()).toEqual({
				error: "Pick one Freelance token",
			});
		}
		expect(await waiting()).toEqual([{ id: MAKEGOOD_262 }]);
	});

	test("a merc without one gets nothing", async () => {
		expect(await waiting()).toEqual([]);
		expect((await claim(SCOUT)).status).toBe(404);
		giveClaim();
		expect((await claim(SCOUT, "another-grant")).status).toBe(404);
		expect(await shownTokens()).toEqual({});
	});

	test("nobody claims signed out", async () => {
		giveClaim();
		setSession(null);
		expect((await request(PATH)).status).toBe(401);
		expect((await claim(SCOUT)).status).toBe(401);
	});

	test("the game server gets the token once, and the site counts it once", async () => {
		giveClaim();
		// A sync before the pick has nothing to hand out.
		const before = await sync(HOME, { [SCOUT]: 2 }, paid());
		expect(before.tokenGrants).toEqual([]);
		await claim(SCOUT);
		expect(await shownTokens()).toEqual({ [SCOUT]: 3 });
		// This report is from before the answer that hands the token over.
		const answer = await sync(HOME, { [SCOUT]: 2 }, paid(before.payoutId));
		expect(answer.tokenGrants).toEqual(NEWS);
		expect(await shownTokens()).toEqual({ [SCOUT]: 3 });
		// The answer got lost: the same one comes again, under the same id.
		const again = await sync(HOME, { [SCOUT]: 2 }, paid(before.payoutId));
		expect(again).toMatchObject({
			payoutId: answer.payoutId,
			tokenGrants: NEWS,
		});
		// The server has it: its own count holds it from now on.
		const next = await sync(HOME, { [SCOUT]: 3 }, paid(answer.payoutId));
		expect(next.tokenGrants).toEqual([]);
		expect(await shownTokens()).toEqual({ [SCOUT]: 3 });
		expect((await sync(AWAY, {}, paid())).tokenGrants).toEqual([]);
		expect(await shownTokens()).toEqual({ [SCOUT]: 3 });
	});

	test("an older plugin does not take the token: it stays on the site", async () => {
		giveClaim();
		await claim(SCOUT);
		const older = await sync(HOME, {}, { "X-Renown-Payouts": "none" });
		expect(older.tokenGrants).toEqual([]);
		expect((await sync(HOME, {}, {})).tokenGrants).toEqual([]);
		expect(await shownTokens()).toEqual({ [SCOUT]: 1 });
		const newer = await sync(HOME, {}, paid(older.payoutId));
		expect(newer.tokenGrants).toEqual(NEWS);
	});
});
