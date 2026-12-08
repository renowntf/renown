import { describe, expect, test } from "bun:test";

import {
	DEFAULT_SEASON,
	DEFAULT_SEASON_PARTS,
	LAUNCH_UPDATE,
	RECRUIT_ORDERS,
	SEASON_PASS_REWARDS,
	seasonKeyLabel,
	seasonLabelParts,
} from "../src";

// R-23: the season's name comes from one place, the season config the API
// serves (DEFAULT_SEASON until Admin sets another).

const SEASON_NUMBER = /season \d/i;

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
		const passWords = SEASON_PASS_REWARDS.flatMap((reward) => [
			reward.free.label,
			reward.premium.label,
		]);
		const orderWords = (keep: (id: string) => boolean) =>
			RECRUIT_ORDERS.filter((order) => keep(order.id)).flatMap((order) => [
				order.task,
				order.how,
			]);
		const words = [...orderWords(() => true), ...passWords].join("\n");
		// The briefing order names the launch update (the test below).
		const seasonWords = [
			...orderWords((id) => id !== "season-update"),
			...passWords,
		].join("\n");
		expect(words).not.toContain("Season 0");
		expect(seasonWords).not.toContain("The Foundry");
		expect(words).toContain(`Sign up for ${DEFAULT_SEASON_PARTS.season}`);
	});

	// The naming rule of 8 Dec 2026: the update page is the launch update's,
	// The Foundry, not a season's.
	test("the briefing order names the launch update and goes to its page", () => {
		const order = RECRUIT_ORDERS.find((entry) => entry.id === "season-update");
		expect(order?.href).toBe(LAUNCH_UPDATE.href);
		expect(order?.task).toContain(LAUNCH_UPDATE.shortName);
		expect(`${order?.task}\n${order?.how}`).not.toMatch(SEASON_NUMBER);
	});

	test("a season key reads as the launch update, the running season or nothing", () => {
		expect(LAUNCH_UPDATE.seasonKey).toBe("season-0");
		expect(seasonKeyLabel("season-0", DEFAULT_SEASON)).toBe(
			LAUNCH_UPDATE.shortName
		);
		expect(seasonKeyLabel(DEFAULT_SEASON.id, DEFAULT_SEASON)).toBe(
			DEFAULT_SEASON.label
		);
		const running = { id: "season-4", label: "Season 4 · Smissmas 2027" };
		expect(seasonKeyLabel("season-4", running)).toBe(running.label);
		// A key that is neither: no number built from it.
		expect(seasonKeyLabel("season-3", running)).toBeNull();
		expect(seasonKeyLabel(DEFAULT_SEASON.id, running)).toBeNull();
		expect(seasonKeyLabel("season-4", { ...running, label: " " })).toBeNull();
	});
});
