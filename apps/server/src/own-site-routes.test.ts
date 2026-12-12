import { beforeEach, describe, expect, test } from "bun:test";

import {
	postJson,
	request,
	setSession,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";

// Changes another site's page makes a player's browser send are refused on
// every route, before the route runs. Game servers and bots send no Origin.

useRenownRoutes();

const BUY = "/api/renown/spell-shop/purchase";
const FOREIGN = "https://other.example";

describe("Changes from other sites", () => {
	beforeEach(() => setSession(null));

	test("a script on another site cannot post", async () => {
		const answer = await postJson(BUY, {}, { origin: FOREIGN });
		expect(answer.status).toBe(403);
		expect(await answer.json()).toEqual({
			error: "Changes come from Renown only",
		});
	});

	test("a plain form post from another site is refused", async () => {
		// A form needs no preflight, so the browser sends it as it is.
		const answer = await request(BUY, {
			body: "{}",
			headers: { "content-type": "text/plain", origin: FOREIGN },
			method: "POST",
		});
		expect(answer.status).toBe(403);
	});

	test("a sandboxed frame or data: page (Origin null) is refused", async () => {
		const answer = await postJson(BUY, {}, { origin: "null" });
		expect(answer.status).toBe(403);
	});

	test("no Origin, but the browser says another site sent it", async () => {
		const answer = await postJson(BUY, {}, { "sec-fetch-site": "cross-site" });
		expect(answer.status).toBe(403);
	});

	test("every change method and the AI route are covered", async () => {
		for (const method of ["PUT", "PATCH", "DELETE"]) {
			const answer = await request("/api/renown/profile", {
				headers: { origin: FOREIGN },
				method,
			});
			expect(answer.status).toBe(403);
		}
		const ai = await postJson("/ai", { messages: [] }, { origin: FOREIGN });
		expect(ai.status).toBe(403);
	});

	test("the portal, the API's own pages and servers reach the route", async () => {
		const portal = await postJson(BUY, {}, { origin: testEnv.CORS_ORIGIN });
		const ownHost = await postJson(
			BUY,
			{},
			{ host: "api.renown.example", origin: "https://api.renown.example" }
		);
		const server = await postJson(BUY, {});
		// The route itself answers: nobody is signed in.
		for (const answer of [portal, ownHost, server]) {
			expect(answer.status).toBe(401);
		}
	});

	test("reads from another site are left to each route", async () => {
		const answer = await request("/health", {
			headers: { origin: FOREIGN },
		});
		expect(answer.status).toBe(200);
	});
});
