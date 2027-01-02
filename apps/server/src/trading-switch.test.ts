import { describe, expect, test } from "bun:test";
import { DEFAULT_TRADE_RULES, parseTradeOffer } from "@renown/game-data";

import {
	ada,
	admin,
	ben,
	cal,
	database,
	mod,
	request,
	signIn,
} from "./chat-routes-harness";
import { testEnv } from "./renown-routes-harness";
import { signInStaff } from "./test-helpers/staff-session";
import { AFTER, both, useTrades } from "./test-helpers/trade-kit";
import { deal, post, SITE, STAFF, TRADES } from "./test-helpers/trade-requests";

// RENOWN_TRADING over every trade route: "off" is a 404 to everybody, "staff"
// to everybody but staff who passed their second step. Example data only.

useTrades();

/** Every trade route there is. A new one belongs in this list. */
const READS = [
	TRADES,
	`${TRADES}/partners?q=a`,
	`${TRADES}/inventory/${ben.steamId}`,
	`${TRADES}/live/example?rev=0`,
	STAFF,
	`${STAFF}/reports`,
];
const BIG = { reason: "a".repeat(40_000) };
const WRITES: readonly (readonly [path: string, body: unknown])[] = [
	...[
		"offers/example/accept",
		"offers/example/cancel",
		"offers/example/decline",
		"live",
		...["chat", "confirm", "items", "join", "leave", "ready"].map(
			(step) => `live/example/${step}`
		),
		"blocks",
		"choices",
		"reports",
	].map((path) => [`${TRADES}/${path}`, {}] as const),
	[`${TRADES}/offers`, deal],
	[`${TRADES}/offers`, BIG],
	[`${STAFF}/rules`, DEFAULT_TRADE_RULES],
	[`${STAFF}/rules`, BIG],
	[`${STAFF}/x/reverse`, { reason: "Example" }],
	[`${STAFF}/x/reverse`, BIG],
	[`${STAFF}/reports/x/words`, {}],
	[`${STAFF}/reports/x/close`, {}],
];

/** Asks every route, and expects this answer from each. The words tell the
 * switch's own 404 from one about a trade that is not there. */
async function expectEverywhere(status: number, error: unknown) {
	for (const path of READS) {
		const response = await request(path);
		const data = (await response.json()) as Record<string, unknown>;
		expect([path, response.status, data.error]).toEqual([path, status, error]);
	}
	for (const [path, body] of WRITES) {
		const { data, response } = await post(path, body);
		expect([path, response.status, data.error]).toEqual([path, status, error]);
	}
}

describe("switched on for staff only", () => {
	/** Ada is an admin and Ben a mod; Cal stays a merc. */
	const staffTry = () => {
		testEnv.RENOWN_TRADING = "staff";
		const roles = new Map([
			[ada.id, "admin"],
			[ben.id, "mod"],
		]);
		database.seed(
			"user",
			database
				.documents("user")
				.map((user) => ({ ...user, role: roles.get(String(user._id)) }))
		);
	};

	test("a guest and a merc find nothing on any route", async () => {
		staffTry();
		for (const merc of [null, cal]) {
			signIn(merc);
			await expectEverywhere(404, "Not found");
			const plain = await request(`${TRADES}/offers`, {
				body: "x",
				headers: SITE,
				method: "POST",
			});
			expect(plain.status).toBe(404);
		}
	});

	test("staff need their second step first, on every route", async () => {
		staffTry();
		for (const role of ["admin", "mod"] as const) {
			signInStaff(role);
			const answer = await request(TRADES);
			expect(answer.status).toBe(403);
			const { error } = (await answer.json()) as { error: unknown };
			expect(error).toBeString();
			await expectEverywhere(403, error);
			signInStaff(role, new Date());
			expect((await request(TRADES)).status).toBe(200);
		}
	});

	test("staff trade with staff, and with nobody else", async () => {
		staffTry();
		signIn(ada, "admin");
		const cannot = `${cal.name} cannot trade right now.`;
		const outside = await post(`${TRADES}/offers`, {
			...deal,
			get: [],
			to: cal.steamId,
		});
		expect(outside.data.error).toBe(cannot);
		const invite = await post(`${TRADES}/live`, { with: cal.steamId });
		expect(invite.data.error).toBe(cannot);
		expect(database.documents("renown_notifications")).toEqual([]);
		const { data, response } = await post(`${TRADES}/offers`, deal);
		expect(response.status).toBe(200);
		const offer = parseTradeOffer(data.offer);
		const accept = `${TRADES}/offers/${offer?.id}/accept`;
		signIn(ben);
		expect((await post(accept, { hash: offer?.hash })).response.status).toBe(
			404
		);
		signIn(ben, "mod");
		expect((await post(accept, { hash: offer?.hash })).response.status).toBe(
			200
		);
		expect(both()).toEqual(AFTER);
	});
});

describe("switched off", () => {
	test("every route answers 404, whoever asks", async () => {
		testEnv.RENOWN_TRADING = "off";
		const askers = [
			() => signIn(null),
			() => signIn(ada),
			() => signIn(mod, "mod"),
			() => signIn(admin, "admin"),
		];
		for (const asker of askers) {
			asker();
			await expectEverywhere(404, "Not found");
		}
	});
});
