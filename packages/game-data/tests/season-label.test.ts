import { describe, expect, test } from "bun:test";

import {
	DEFAULT_SEASON,
	DEFAULT_SEASON_PARTS,
	RECRUIT_ORDERS,
	SEASON_PASS_REWARDS,
	seasonLabelParts,
} from "../src";

// R-23: the season's name comes from one place, the season config the API
// serves (DEFAULT_SEASON until Admin sets another).

describe("season label", () => {
	test("the season in force is Season 1, Smissmas, 100 levels", () => {
		expect(DEFAULT_SEASON).toMatchObject({
			endDate: "2027-01-15",
			label: "Season 1 · Smissmas",
			number: 1,
			passLevels: 100,
			startDate: "2026-12-01",
		});
		expect(DEFAULT_SEASON_PARTS).toEqual({
			name: "Smissmas",
			season: "Season 1",
		});
	});

	test("a label splits into the season and its name", () => {
		expect(
			seasonLabelParts({ label: "Season 4 · Smissmas 2026", number: 4 })
		).toEqual({
			name: "Smissmas 2026",
			season: "Season 4",
		});
		expect(seasonLabelParts({ label: "Season 2", number: 2 })).toEqual({
			name: null,
			season: "Season 2",
		});
		expect(seasonLabelParts({ label: "", number: 3 })).toEqual({
			name: null,
			season: "Season 3",
		});
	});

	test("the recruitment orders and pass badges name the season in force", () => {
		const words = [
			...RECRUIT_ORDERS.flatMap((order) => [order.task, order.how]),
			...SEASON_PASS_REWARDS.flatMap((reward) => [
				reward.free.label,
				reward.premium.label,
			]),
		].join("\n");
		expect(words).not.toContain("Season 0");
		expect(words).not.toContain("The Foundry");
		expect(words).toContain(`Sign up for ${DEFAULT_SEASON_PARTS.season}`);
	});
});
