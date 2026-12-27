import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import {
	getPlaylistState,
	MODIFIERS,
	NAMED_BY_SERVER_MODIFIERS,
} from "@renown/game-data";

import {
	request,
	resetRouteInvariants,
	useRenownRoutes,
} from "./renown-routes-harness";

// The modifiers of #195 and the Bot Multiplier (#197) only go to a game server
// whose plugin build names them. An older build keeps its map and its rules,
// without the modifier.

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

function blitzRollsBots(date: Date): boolean {
	return getPlaylistState("blitz", date).current.modifiers.some((id) =>
		id.startsWith("bots_")
	);
}

/** The window's first Blitz mission that runs a Bot Multiplier, if any. */
function blitzBots(date: Date) {
	return getPlaylistState("blitz", date).current.entries.find(
		(entry) => entry.botMultiplier
	);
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
			const at = new Date(START + slot * SLOT_MS);
			// A Bot Multiplier's level belongs to a mission: tested below.
			if (blitzRollsBots(at)) {
				continue;
			}
			setSystemTime(at);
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

	test("a Bot Multiplier goes to a server that names it, on its mission", async () => {
		const at = Array.from(
			{ length: 60 },
			(_, slot) => new Date(START + slot * SLOT_MS)
		).find((date) => blitzBots(date));
		const entry = at && blitzBots(at);
		expect(entry).toBeDefined();
		if (!(at && entry?.botMultiplier)) {
			return;
		}
		setSystemTime(at);
		const mission = `?map=${entry.mapId}&popfile=${entry.popfile}`;
		expect(
			await blitzModifiers(`${mission}&modifiers=${EVERY_MODIFIER}`)
		).toEqual([entry.botMultiplier]);
		// A build that only names the modifiers of #195 plays it as it is.
		expect(await blitzModifiers(`${mission}&modifiers=fog,x10`)).toEqual([]);
		expect(await blitzModifiers(mission)).toEqual([]);
		// No mission of the window: no level to run.
		expect(await blitzModifiers(`?modifiers=${EVERY_MODIFIER}`)).toEqual([]);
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
