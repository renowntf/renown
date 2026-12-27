import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import { MODIFIERS, NAMED_BY_SERVER_MODIFIERS } from "@renown/game-data";

import {
	request,
	resetRouteInvariants,
	useRenownRoutes,
} from "./renown-routes-harness";

// The modifiers of #195 only go to a game server whose plugin build names
// them. An older build keeps its map and its rules, without the modifier.

useRenownRoutes();

const START = Date.parse("2026-12-29T09:00:00.000Z");
const SLOT_MS = 2 * 3_600_000;
const EVERY_MODIFIER = MODIFIERS.map((entry) => entry.id).join(",");

async function blitzModifiers(query = "") {
	const answer = await request(`/api/renown/playlists/blitz/server${query}`);
	expect(answer.status).toBe(200);
	const data = (await answer.json()) as {
		modifierCsv: string;
		modifiers: string[];
	};
	expect(data.modifierCsv).toBe(data.modifiers.join(","));
	return data.modifiers;
}

describe("modifiers a game server can run", () => {
	beforeEach(resetRouteInvariants);
	afterEach(() => {
		setSystemTime();
	});

	test("only a server that names a new modifier is told to run it", async () => {
		const isNew = (id: string) =>
			NAMED_BY_SERVER_MODIFIERS.some((entry) => entry === id);
		const seen = new Set<string>();
		// A day and a half of Blitz windows rolls the whole pool.
		for (let slot = 0; slot < 18; slot++) {
			setSystemTime(new Date(START + slot * SLOT_MS));
			const [rolled, ...more] = await blitzModifiers(
				`?modifiers=${EVERY_MODIFIER}`
			);
			expect(more).toEqual([]);
			expect(rolled).toBeDefined();
			if (rolled) {
				seen.add(rolled);
				const older = await blitzModifiers();
				expect(older).toEqual(isNew(rolled) ? [] : [rolled]);
				expect(await blitzModifiers("?modifiers=glass_cannon,x10")).toEqual(
					older
				);
			}
		}
		expect([...seen].some(isNew)).toBe(true);
		expect([...seen].every(isNew)).toBe(false);
	});

	test("refuses a list that is not modifier ids", async () => {
		expect(
			(
				await request(
					"/api/renown/playlists/blitz/server?modifiers=%3Cscript%3E"
				)
			).status
		).toBe(400);
	});
});
