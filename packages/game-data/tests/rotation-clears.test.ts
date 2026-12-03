import { describe, expect, test } from "bun:test";

import {
	getPlaylistStates,
	ROTATION_CLEAR_XP_MAX,
	ROTATION_CLEAR_XP_MIN,
	roundStarts,
	rotationClearKey,
	rotationClearRound,
	rotationClearXp,
} from "../src/index";

// Example dates only.
const AT = new Date("2026-12-01T12:00:00.000Z");

describe("rotation clear XP", () => {
	test("pays 100 per wave played, between the floor and the ceiling", () => {
		expect(rotationClearXp({ mode: "rift", startWave: 1, waves: 5 })).toBe(500);
		expect(rotationClearXp({ mode: "rift", startWave: 1, waves: 1 })).toBe(
			ROTATION_CLEAR_XP_MIN
		);
		expect(rotationClearXp({ mode: "rift", startWave: 1, waves: 30 })).toBe(
			ROTATION_CLEAR_XP_MAX
		);
		// A Blitz that starts on wave 5 of 7 plays three waves.
		expect(rotationClearXp({ mode: "rift", startWave: 5, waves: 7 })).toBe(300);
	});

	test("an Expedition has no clear to pay", () => {
		expect(
			rotationClearXp({ mode: "expedition", startWave: 1, waves: null })
		).toBe(0);
	});

	test("the key is one per merc, entry and round", () => {
		expect(
			rotationClearKey("76561198000000001", "missions:mvm_decoy", "w1")
		).toBe("76561198000000001:missions:mvm_decoy:w1");
	});
});

describe("rotation clear rounds", () => {
	const states = getPlaylistStates(AT);
	const missions = states.find((state) => state.playlist.id === "missions");

	test("a won run in rotation belongs to the current window", () => {
		const entry = missions?.current.entries.find(
			(candidate) => candidate.popfile
		);
		expect(entry).toBeDefined();
		const round = rotationClearRound(states, "missions", entry?.popfile ?? "");
		expect(round?.entry.id).toBe(entry?.id);
		expect(round?.roundKey).toBe(missions?.current.key);
	});

	test("a mission out of rotation or an unknown playlist has no round", () => {
		expect(
			rotationClearRound(states, "missions", "mvm_example_nowhere")
		).toBeNull();
		expect(rotationClearRound(states, null, "mvm_decoy")).toBeNull();
		expect(
			rotationClearRound(states, "no-such-playlist", "mvm_decoy")
		).toBeNull();
	});

	test("every shown entry has the start of its round", () => {
		const starts = roundStarts(states);
		for (const state of states) {
			for (const entry of state.current.entries) {
				expect(starts.get(entry.id)).toBeLessThanOrEqual(AT.getTime());
			}
		}
	});
});
