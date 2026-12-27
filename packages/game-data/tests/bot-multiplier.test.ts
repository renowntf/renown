import { describe, expect, test } from "bun:test";

import {
	BOT_MULTIPLIER_FAMILY,
	BOT_MULTIPLIER_LEVELS,
	BOT_MULTIPLIER_ON_SERVER,
	botMultiplierId,
	botMultiplierLevel,
	botMultiplierLevelsFor,
	botMultiplierSettings,
	botMultiplierText,
	DEFAULT_BOT_MULTIPLIER,
	DEFAULT_TUNABLES,
	fitBotMultiplier,
	getPlaylistStates,
	HELD_MODIFIERS,
	isModifierId,
	MODIFIERS,
	missionWaveCounts,
	NAMED_BY_SERVER_MODIFIERS,
	OFFERED_TUNABLE_SECTIONS,
	offeredPoolEntries,
	publicTunables,
	TUNABLE_SECTIONS,
	tunablesProblem,
	withoutRetiredTunables,
} from "../src/index";

// The Bot Multiplier was held back until the game server could raise a
// mission's robot counts (#197). It is offered now, and only a server that
// names a level is told to run it (modifier-support.ts).

// One date a day for six weeks from Tuesday 1 Dec 2026, odd and even weeks.
const DATES = Array.from(
	{ length: 42 },
	(_, day) => new Date(Date.UTC(2026, 11, 1 + day, 12, 0))
);
const LEVEL_IDS = BOT_MULTIPLIER_LEVELS.map((level) => botMultiplierId(level));

describe("Bot Multiplier on", () => {
	test("the nine levels are modifiers and none is held back", () => {
		expect(BOT_MULTIPLIER_ON_SERVER).toBe(true);
		expect(LEVEL_IDS).toHaveLength(9);
		expect(LEVEL_IDS.every(isModifierId)).toBe(true);
		expect(
			MODIFIERS.map((entry) => entry.id).filter((id) => id.startsWith("bots_"))
		).toEqual(LEVEL_IDS);
		expect(HELD_MODIFIERS).toEqual([]);
	});

	test("a server has to name every level", () => {
		for (const id of LEVEL_IDS) {
			expect(NAMED_BY_SERVER_MODIFIERS).toContain(id);
		}
	});

	test("the text promises longer waves for the same cash", () => {
		const { description, label, notice } = botMultiplierText(3);
		expect(label).toBe("3x Bots");
		expect(description).toContain("no more on the field at once");
		expect(description).toContain("the same cash");
		expect(notice).toBe(
			"3x Bots: three times the robots this mission, for the same cash."
		);
	});

	test("pools keep the family", () => {
		const pool = ["big_squad", BOT_MULTIPLIER_FAMILY, "hardcore"];
		expect(offeredPoolEntries(pool)).toEqual(pool);
	});

	test("six times and up need Big Squad; an admin can turn it all off", () => {
		expect(botMultiplierLevelsFor("blitz", false)).toEqual([2, 3]);
		expect(botMultiplierLevelsFor("elite", false)).toEqual([3, 4, 5]);
		expect(botMultiplierLevelsFor("elite", true)).toEqual([
			3, 4, 5, 6, 7, 8, 9, 10,
		]);
		const off = botMultiplierSettings({ enabled: false });
		expect(botMultiplierLevelsFor("elite", true, off)).toEqual([]);
	});

	test("a level steps down until the biggest wave fits", () => {
		const popfile = "mvm_decoy";
		const waves = missionWaveCounts(popfile) ?? [];
		expect(waves.length).toBeGreaterThan(0);
		const biggest = (level: number) =>
			Math.max(...waves.map(([many, fixed]) => many * level + fixed));
		const tight = { ...DEFAULT_BOT_MULTIPLIER, maxRobotsPerWave: biggest(4) };
		expect(fitBotMultiplier(10, popfile, tight)).toBe(4);
		expect(fitBotMultiplier(3, popfile, tight)).toBe(3);
		const none = { ...DEFAULT_BOT_MULTIPLIER, maxRobotsPerWave: 1 };
		expect(fitBotMultiplier(3, popfile, none)).toBeNull();
	});

	test("a mission's level is the window's or lower, never on Teufort's own", () => {
		let rolled = 0;
		for (const date of DATES) {
			for (const { current } of getPlaylistStates(date)) {
				const level = current.modifiers
					.map(botMultiplierLevel)
					.find((found) => found !== null);
				rolled += level ? 1 : 0;
				for (const entry of current.entries) {
					const mission = botMultiplierLevel(entry.botMultiplier) ?? 0;
					expect(mission).toBeLessThanOrEqual(level ?? 0);
					if (entry.aotSide) {
						expect(mission).toBe(0);
					}
				}
			}
		}
		expect(rolled).toBeGreaterThan(0);
	});

	test("Blitz still rolls one modifier and Elite two", () => {
		for (const date of DATES) {
			const states = getPlaylistStates(date);
			const blitz = states.find((state) => state.playlist.id === "blitz");
			const elite = states.find((state) => state.playlist.id === "elite");
			expect(blitz?.current.modifiers).toHaveLength(1);
			// Elite adds Big Squad in even weeks on top of its two.
			const own = elite?.current.modifiers.filter((id) => id !== "big_squad");
			expect(own).toHaveLength(2);
		}
	});

	test("the admin and the site are offered its tunables", () => {
		expect(OFFERED_TUNABLE_SECTIONS).toEqual(TUNABLE_SECTIONS);
		expect(Object.keys(publicTunables(DEFAULT_TUNABLES))).toContain(
			"botMultiplier"
		);
	});

	test("a stored config with the dropped cash and cap still checks", () => {
		const stored: unknown = {
			botMultiplier: {
				cashSlope: 0.5,
				enabled: false,
				robotCap: 22,
				tankHealth: true,
			},
		};
		expect(tunablesProblem(stored)).toBeUndefined();
		expect(withoutRetiredTunables(stored)).toEqual({
			botMultiplier: { enabled: false },
		});
	});
});
