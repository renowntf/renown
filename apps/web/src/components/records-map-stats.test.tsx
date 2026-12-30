import { afterEach, beforeAll, expect, mock, test } from "bun:test";
import { type CompetitiveStats, emptyRunTotals } from "@renown/game-data";

import { answer, only } from "./board-answers-fake";
import { fakeBoardScreens, forgetScreens, render } from "./board-screens-fakes";
import type * as StatsModule from "./portal/records-map-stats";
import type * as StoreModule from "./records-gate-store";

// A map's field report: an Expedition map has runs but no win to count, so
// no win ratio of 0%. Example data only.

let store: typeof StoreModule;
let Stats: typeof StatsModule.RecordsMapStats;
let attempts = 0;

const line = () => ({
	attempts,
	averageClearSeconds: null,
	bestClearSeconds: null,
	clears: 0,
	key: "all",
	map: null,
	winRatio: 0,
});

beforeAll(async () => {
	await fakeBoardScreens(mock);
	mock.module("./use-run-stats", () => ({
		useMapRunStats: () => ({
			competitive: {
				generatedAt: "2026-12-08T00:00:00.000Z",
				id: "cp_example",
				maps: [],
				missions: [],
				overall: line(),
				scope: "map",
			} satisfies CompetitiveStats,
			mine: null,
			status: "ready",
			totals: {
				generatedAt: "2026-12-08T00:00:00.000Z",
				map: { ...emptyRunTotals(), map: "cp_example", runs: 7 },
				missions: [],
			},
		}),
	}));
	store = await import("./records-gate-store");
	({ RecordsMapStats: Stats } = await import("./portal/records-map-stats"));
});

afterEach(forgetScreens);

test("no win ratio on a map without an attempt that can be won", () => {
	answer(store.gateRead, only("runs"));
	const draw = () =>
		render(<Stats mapId="cp_example" missions={[]} steamId={null} />);
	attempts = 0;
	expect(draw()).toContain("Runs fought");
	expect(draw()).not.toContain("Win ratio");
	attempts = 3;
	expect(draw()).toContain("Win ratio");
});
