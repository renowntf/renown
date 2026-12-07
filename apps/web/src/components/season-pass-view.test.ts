import { describe, expect, test } from "bun:test";

import { stateWord } from "./portal/season-pass-words";
import { parseSeasonPassState, passSteamFeature } from "./season-pass-view";

// Brief 2, decision 1: an account without Steam never sees a live claim on
// the pass. The pass answer says so up front (steam: false), and the sheet
// shows the one link-Steam panel in place of every claim control.

const ANSWER = { claimed: [], level: 1, seasonId: "season-1", xp: 0 };

describe("the pass answer and Steam", () => {
	test("steam: false is an account that cannot claim", () => {
		const state = parseSeasonPassState({ ...ANSWER, steam: false });
		expect(state?.steam).toBe(false);
		expect(passSteamFeature(state)).toBe("season-pass");
	});

	test("a Steam account, or an older answer without the field, can claim", () => {
		expect(
			passSteamFeature(parseSeasonPassState({ ...ANSWER, steam: true }))
		).toBeNull();
		expect(passSteamFeature(parseSeasonPassState(ANSWER))).toBeNull();
		expect(passSteamFeature(null)).toBeNull();
	});

	test("a reached cell says Claim only while claims are open", () => {
		expect(stateWord("earned", true)).toBe("Claim");
		expect(stateWord("earned", false)).toBe("Reached");
		expect(stateWord("claimed", false)).toBe("Claimed");
		expect(stateWord("locked", false)).toBe("Locked");
	});
});
