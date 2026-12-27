import { describe, expect, test } from "bun:test";

import {
	getPlaylistStates,
	isModifierId,
	PLAYLIST_IDS,
	possibleModifiers,
} from "../src/index";

const HOUR = 3_600_000;
const START = Date.parse("2026-12-01T00:00:00.000Z");

describe("possible modifiers", () => {
	const all = possibleModifiers(PLAYLIST_IDS);

	test("every modifier a window rolls is on the list for its playlist", () => {
		// Five weeks, every two hours: each weekly, daily and Blitz roll.
		const seen = new Set<string>();
		for (let at = START; at < START + 35 * 24 * HOUR; at += 2 * HOUR) {
			for (const state of getPlaylistStates(new Date(at))) {
				for (const id of state.current.modifiers.filter(isModifierId)) {
					seen.add(id);
					const entry = all.find((item) => item.modifier.id === id);
					expect(
						entry?.rolls.some((roll) => roll.playlistId === state.playlist.id),
						`${state.playlist.id} rolled ${id}`
					).toBe(true);
				}
			}
		}
		expect(seen.size).toBeGreaterThan(2);
	});

	test("only lists the playlists asked about", () => {
		const expeditions = possibleModifiers(["expeditions"]);
		expect(expeditions.map((item) => item.modifier.id)).toEqual([
			"big_squad",
			"haunted",
			"field_respawn",
			"spell_drops",
			"wild_magic",
			"fog",
			"fast_hands",
			"randomizer",
			"grappling_hooks",
			"mannpower",
			"odd_jobs",
			"bots_2x",
			"bots_3x",
		]);
		expect(
			expeditions.every((item) =>
				item.rolls.every((roll) => roll.playlistId === "expeditions")
			)
		).toBe(true);
		expect(possibleModifiers([])).toEqual([]);
	});

	test("says how often, and the odds when a pool has more than it picks", () => {
		const haunted = all.find((item) => item.modifier.id === "haunted");
		expect(haunted?.rolls).toEqual([
			{ playlistId: "expeditions", when: "Every other day, 1 of 12" },
		]);
		// The Bot Multiplier counts as one entry, whatever its level.
		const threeTimes = all.find((item) => item.modifier.id === "bots_3x");
		expect(threeTimes?.rolls).toContainEqual({
			playlistId: "expeditions",
			when: "Every other day, 1 of 12",
		});
		// Six times and up need Big Squad, which only Elite Ops rolls with it.
		const tenTimes = all.find((item) => item.modifier.id === "bots_10x");
		expect(tenTimes?.rolls.map((roll) => roll.playlistId)).toEqual(["elite"]);
		// The objective playlists take turns by day: no odds.
		const noRespawns = all.find((item) => item.modifier.id === "no_respawn");
		expect(noRespawns?.rolls).toEqual([
			{ playlistId: "raid", when: "Every other day" },
			{ playlistId: "escort", when: "Every other day" },
			{ playlistId: "civilian", when: "Every other day" },
			{ playlistId: "fort", when: "Every other day" },
		]);
	});

	test("Spell Drops and Wild Magic roll in Expeditions only", () => {
		for (const id of ["spell_drops", "wild_magic"]) {
			const entry = all.find((item) => item.modifier.id === id);
			expect(entry?.rolls).toEqual([
				{ playlistId: "expeditions", when: "Every other day, 1 of 12" },
			]);
			expect(entry?.modifier.description.startsWith("Expeditions only.")).toBe(
				true
			);
		}
	});

	test("an Expedition window rolls each spell modifier within five weeks", () => {
		const seen = new Set<string>();
		for (let at = START; at < START + 35 * 24 * HOUR; at += 2 * HOUR) {
			for (const state of getPlaylistStates(new Date(at))) {
				if (state.playlist.id === "expeditions") {
					for (const id of state.current.modifiers) {
						seen.add(id);
					}
				}
			}
		}
		expect(seen.has("spell_drops")).toBe(true);
		expect(seen.has("wild_magic")).toBe(true);
	});
});
