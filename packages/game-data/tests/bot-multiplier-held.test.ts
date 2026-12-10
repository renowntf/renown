import { describe, expect, test } from "bun:test";

import {
	BOT_MULTIPLIER_FAMILY,
	BOT_MULTIPLIER_ON_SERVER,
	botMultiplierLevelsFor,
	DEFAULT_BOT_MULTIPLIER,
	DEFAULT_TUNABLES,
	getPlaylistStates,
	HELD_MODIFIERS,
	isModifierId,
	MODIFIERS,
	OFFERED_TUNABLE_SECTIONS,
	offeredPoolEntries,
	publicTunables,
	TUNABLE_SECTIONS,
	tunablesProblem,
} from "../src/index";

// The game server has no popfile rewrite yet, so the Bot Multiplier family is
// held back: nothing offers a "3x Bots" window that would play a stock
// mission. The plugin test checks the other side (held_modifiers fixture).

// One date a day for six weeks from Tuesday 1 Dec 2026, odd and even weeks.
const DATES = Array.from(
	{ length: 42 },
	(_, day) => new Date(Date.UTC(2026, 11, 1 + day, 12, 0))
);

describe("Bot Multiplier held back", () => {
	test("the game server does not run it yet", () => {
		expect(BOT_MULTIPLIER_ON_SERVER).toBe(false);
	});

	test("no modifier a window can run is a bots_ level", () => {
		const ids = MODIFIERS.map((entry) => entry.id);
		expect(ids.filter((id) => id.startsWith("bots_"))).toEqual([]);
		expect(isModifierId("bots_2x")).toBe(false);
		expect(isModifierId("bots_10x")).toBe(false);
	});

	test("the nine levels are listed as held", () => {
		expect(HELD_MODIFIERS.map((entry) => entry.id)).toEqual([
			"bots_2x",
			"bots_3x",
			"bots_4x",
			"bots_5x",
			"bots_6x",
			"bots_7x",
			"bots_8x",
			"bots_9x",
			"bots_10x",
		]);
		for (const entry of HELD_MODIFIERS) {
			expect(entry.label.length).toBeGreaterThan(0);
		}
	});

	test("pools and weeks drop the family", () => {
		expect(
			offeredPoolEntries(["big_squad", BOT_MULTIPLIER_FAMILY, "hardcore"])
		).toEqual(["big_squad", "hardcore"]);
	});

	test("no level rolls even when the admin turns it on", () => {
		const on = { ...DEFAULT_BOT_MULTIPLIER, enabled: true };
		const playlists = ["blitz", "elite", "expeditions", "missions"] as const;
		for (const playlist of playlists) {
			expect(botMultiplierLevelsFor(playlist, true, on)).toEqual([]);
			expect(botMultiplierLevelsFor(playlist, false, on)).toEqual([]);
		}
	});

	test("no playlist window offers a bots_ modifier or a bot level", () => {
		for (const date of DATES) {
			for (const state of getPlaylistStates(date)) {
				for (const window of [state.current, state.next]) {
					const bots = window.modifiers.filter((id) => id.startsWith("bots_"));
					expect(bots).toEqual([]);
					for (const entry of window.entries) {
						expect(entry.botMultiplier ?? null).toBeNull();
					}
				}
			}
		}
	});

	test("Blitz still rolls one modifier and Elite two", () => {
		for (const date of DATES) {
			const states = getPlaylistStates(date);
			const blitz = states.find((state) => state.playlist.id === "blitz");
			const elite = states.find((state) => state.playlist.id === "elite");
			expect(blitz?.current.modifiers).toHaveLength(1);
			// Elite adds Big Squad in even weeks on top of its two.
			const rolled = elite?.current.modifiers.filter(
				(id) => id !== "big_squad"
			);
			expect(rolled).toHaveLength(2);
		}
	});

	test("the admin and the site are not offered its tunables", () => {
		const offered = OFFERED_TUNABLE_SECTIONS.map((section) => section.id);
		const all = TUNABLE_SECTIONS.map((section) => section.id);
		const site = Object.keys(publicTunables(DEFAULT_TUNABLES));
		expect(offered).not.toContain("botMultiplier");
		expect(offered).toHaveLength(all.length - 1);
		expect(all).toContain("botMultiplier");
		expect(site).not.toContain("botMultiplier");
	});

	test("a stored config that sets it still checks", () => {
		const stored = { botMultiplier: { enabled: false } };
		expect(tunablesProblem(stored)).toBeUndefined();
	});
});
