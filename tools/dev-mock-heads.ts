// Robot heads in the mock API (see dev-mock-api.ts). Example data only.
//
//   GET /api/renown/heads     the example merc's backpack
//   MOCK_HEADS=empty|closed   no heads yet, or the API down (503)
//
// The debrief mock adds each merc's sack with `withMockHeads`, and a plain
// report (no debrief) gets the API's Head count with `mockHeadCount`.

import { bankHeads } from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { EXAMPLE_MERC } from "./dev-mock-examples";

/** EXAMPLE DATA: the backpack before the example run (Collector's Book ids). */
const BACKPACK_BEFORE: Readonly<Record<string, number>> = {
	bowman: 14,
	"buff-soldier": 3,
	"captain-punch": 2,
	"crit-soldier": 6,
	"cyber-scout:giant": 1,
	demoknight: 31,
	demoman: 22,
	engineer: 2,
	"force-a-nature-scout": 11,
	"giant-charged-soldier": 15,
	"giant-heavy": 9,
	"giant-pyro": 4,
	"giant-soldier": 7,
	heavy: 40,
	"heavyweight-champ": 17,
	"minor-league-scout": 8,
	pyro: 27,
	scout: 38,
	"sentry-buster": 10,
	"sergeant-crits": 1,
	soldier: 40,
	spy: 5,
	"super-scout": 6,
	"uber-medic": 12,
};

/** EXAMPLE DATA: each example merc's sack from the example run, by Steam id
 * (the party's mercs, dev-mock-party-data.ts). */
const SACKS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
	// Demo, Engie.
	"76561198000000015": { demoknight: 3, soldier: 2, spy: 1 },
	"76561198000000013": { engineer: 1, scout: 2 },
	[EXAMPLE_MERC.steamId]: {
		"crit-soldier": 2,
		"giant-charged-soldier": 2,
		"giant-heavy": 1,
		heavy: 2,
		scout: 4,
		"sentry-buster": 1,
		"sergeant-crits": 1,
		soldier: 3,
	},
	// Heavy, Medic, Scout.
	"76561198000000011": {
		"giant-charged-soldier": 1,
		heavy: 3,
		"heavyweight-champ": 2,
		scout: 6,
	},
	"76561198000000012": { "uber-medic": 1 },
	"76561198000000014": { "force-a-nature-scout": 1, pyro: 2, scout: 5 },
};

const BANKED = bankHeads(BACKPACK_BEFORE, SACKS[EXAMPLE_MERC.steamId] ?? {});

/** Adds the example sacks to a debrief's squad, as banked into a backpack. The
 * reader banks into the example backpack; the others into empty backpacks. */
export function withMockHeads<T extends { squad: readonly object[] }>(
	debrief: T
): T {
	return {
		...debrief,
		squad: debrief.squad.map((merc) => {
			const id = (merc as { playerId?: string }).playerId ?? "";
			const sack = SACKS[id];
			if (!sack) {
				return merc;
			}
			const result = id === EXAMPLE_MERC.steamId ? BANKED : bankHeads({}, sack);
			return { ...merc, heads: result.heads };
		}),
	};
}

export function handleMockHeads(
	pathname: string,
	signedIn: boolean
): MockAnswer | null {
	if (pathname !== "/api/renown/heads") {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	const mode = process.env.MOCK_HEADS;
	if (mode === "closed") {
		return refuse("Heads are resting", 503);
	}
	if (mode === "empty") {
		return ok({ collected: 0, meltedBars: 0, stacks: [] });
	}
	const stacks = Object.entries(BANKED.backpack).map(([headId, count]) => ({
		count,
		headId,
	}));
	return ok({
		collected: 612,
		meltedBars: 140 + BANKED.bars,
		stacks,
	});
}

/** The `headCount` of GET /api/renown/match for a run with no debrief, as
 * the API builds it (match-heads.ts): each merc of the example squad with
 * the heads their sack banked. */
export function mockHeadCount(debrief: {
	squad: readonly {
		avatarUrl: string | null;
		classId: string | null;
		displayName: string;
		playerId: string;
		you: boolean;
	}[];
}) {
	return {
		squad: withMockHeads(debrief).squad.map((merc) => ({
			avatarUrl: merc.avatarUrl,
			classId: merc.classId,
			displayName: merc.displayName,
			heads: (merc as { heads?: unknown }).heads ?? [],
			playerId: merc.playerId,
			you: merc.you,
		})),
	};
}
