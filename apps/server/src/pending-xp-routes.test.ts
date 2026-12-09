import { beforeEach, describe, expect, test } from "bun:test";

import {
	database,
	defaultPayload,
	request,
	resetRouteInvariants,
	setSession,
	useRenownRoutes,
} from "./renown-routes-harness";

// XP the website granted (daily duty, community goals, cake) that no game
// server has paid yet: the signed-in merc's progression carries its sum as
// `pendingXp` on the portal and on /me, apart from their level and XP.

useRenownRoutes();

const STEAM_ID = defaultPayload.steamId;
const OTHER_STEAM_ID = "76561198000000999";
const PATHS = ["/api/renown/portal", "/api/renown/me"] as const;

function grant(
	id: string,
	xp: number,
	owner: { paidAt?: Date; steamId?: string } = {}
) {
	return {
		_id: id,
		createdAt: new Date("2026-12-09T01:00:00.000Z"),
		label: id,
		paidAt: owner.paidAt ?? null,
		paidBy: owner.paidAt ? "missions-01" : null,
		source: id.split(":")[0],
		steamId: owner.steamId ?? STEAM_ID,
		xp,
	};
}

async function progression(path: string): Promise<Record<string, unknown>> {
	const response = await request(path);
	expect(response.status).toBe(200);
	const body = (await response.json()) as {
		progression: Record<string, unknown>;
	};
	return body.progression;
}

/** The merc's progression as the portal and /me each answer it. */
function everyProgression(): Promise<Record<string, unknown>[]> {
	return Promise.all(PATHS.map((path) => progression(path)));
}

describe("XP waiting for a game server", () => {
	beforeEach(() => {
		resetRouteInvariants();
		database.seed("account", [
			{ accountId: STEAM_ID, providerId: "steam", userId: "merc-1" },
		]);
		setSession({ user: { id: "merc-1", name: "Waiting merc" } });
	});

	test("sums only this merc's unpaid grants, outside the level and XP", async () => {
		database.seed("renown_xp_grants", [
			grant("daily-duty:1", 100),
			grant("community-goal:1", 500),
			grant("daily-duty:2", 100),
			grant("daily-duty:0", 250, {
				paidAt: new Date("2026-12-01T00:00:00.000Z"),
			}),
			grant("daily-duty:other", 900, { steamId: OTHER_STEAM_ID }),
		]);
		const answers = await everyProgression();
		expect(answers).toHaveLength(PATHS.length);
		for (const answer of answers) {
			expect(answer).toMatchObject({
				pendingXp: 700,
				seasonLevel: 1,
				seasonXp: 0,
			});
		}
	});

	test("is 0 when every grant is paid or someone else's", async () => {
		database.seed("renown_xp_grants", [
			grant("daily-duty:0", 250, {
				paidAt: new Date("2026-12-01T00:00:00.000Z"),
			}),
			grant("daily-duty:other", 900, { steamId: OTHER_STEAM_ID }),
		]);
		const answers = await everyProgression();
		expect(answers.map((answer) => answer.pendingXp)).toEqual([0, 0]);
	});

	test("is 0 for a merc with no grants at all", async () => {
		const answers = await everyProgression();
		expect(answers.map((answer) => answer.pendingXp)).toEqual([0, 0]);
	});

	test("a visitor's portal and the public bootstrap carry none", async () => {
		database.seed("renown_xp_grants", [grant("daily-duty:1", 100)]);
		setSession(null);
		expect((await progression("/api/renown/portal")).pendingXp).toBe(0);
		const bootstrap = (await (
			await request("/api/renown/bootstrap")
		).json()) as { snapshot: { progression: Record<string, unknown> } };
		expect(bootstrap.snapshot.progression.pendingXp).toBe(0);
	});
});
