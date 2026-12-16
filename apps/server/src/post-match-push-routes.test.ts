import { beforeEach, describe, expect, test } from "bun:test";
import { POST_MATCH_EVENT } from "@renown/game-data";

import { eventBus } from "./events";
import {
	defaultPayload,
	postJson,
	resetRouteInvariants,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// A game server's word that a merc's run ended reaches the merc's open site
// at once (queue-push.ts pushRunEnded), not on its next poll. Example data
// only.

useRenownRoutes();

/** The event types pushed on the merc's own topic while `run` ran. */
async function pushed(run: () => Promise<unknown>): Promise<string[]> {
	const types: string[] = [];
	const subscription = eventBus().subscribe(
		[`queue:${defaultPayload.steamId}`],
		(event) => {
			types.push(event.type);
		}
	);
	await run();
	subscription.unsubscribe();
	return types;
}

describe("Run end push", () => {
	beforeEach(resetRouteInvariants);

	test("a match ticket at the end of a run tells the merc's site", async () => {
		const headers = { authorization: `Bearer ${syncToken}` };
		const types = await pushed(async () => {
			const answer = await postJson(
				"/api/renown/motd-ticket",
				{
					purpose: "match",
					runId: "example-run-1",
					serverId: "teufort-01",
					steamId: defaultPayload.steamId,
				},
				headers
			);
			expect(answer.status).toBe(201);
		});
		expect(types).toEqual([POST_MATCH_EVENT]);
	});

	test("a portal ticket or a refused one tells nobody", async () => {
		const types = await pushed(async () => {
			const portal = await postJson(
				"/api/renown/motd-ticket",
				{ serverId: "teufort-01", steamId: defaultPayload.steamId },
				{ authorization: `Bearer ${syncToken}` }
			);
			expect(portal.status).toBe(201);
			const refused = await postJson(
				"/api/renown/motd-ticket",
				{
					purpose: "match",
					runId: "example-run-2",
					serverId: "teufort-01",
					steamId: defaultPayload.steamId,
				},
				{ authorization: "Bearer not-the-token" }
			);
			expect(refused.status).toBeGreaterThanOrEqual(400);
		});
		expect(types).toEqual([]);
	});
});
