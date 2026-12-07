import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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

// On a phone the pass head keeps its height: it hides its overflow, so a
// min-height of 0 let the sheet's grid row shrink to the close bar and the
// show card covered the title, the "100 levels" and "1 of 100" chips.
describe("the pass head on a phone", () => {
	test("is never shrunk below its words", () => {
		const css = readFileSync(
			join(import.meta.dir, "../styles/season-pass/phone.css"),
			"utf8"
		);
		const head = css.match(/^\t\.bp-head \{([^}]*)\}/m)?.[1] ?? "";
		expect(head).toContain("min-height: min-content;");
		expect(head).not.toMatch(/min-height: 0;/);
	});
});
