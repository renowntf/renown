import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { stateWord } from "./portal/season-pass-words";
import { parseSeasonPassState, passSteamFeature } from "./season-pass-view";

// Brief 2, decision 1: an account without Steam never sees a live claim on
// the pass. The pass answer says so up front (steam: false), and the sheet
// shows the one link-Steam panel in place of every claim control.

const ANSWER = { claimed: [], level: 1, seasonId: "season-1", xp: 0 };
const SHEET_RULE = /^\t\.bp \{([^}]*)\}/m;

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

	test("the claimed items come through, each once", () => {
		const items = [{ cosmeticId: "a" }, { cosmeticId: "a" }, null, {}];
		expect(parseSeasonPassState({ ...ANSWER, items })?.items).toEqual(["a"]);
		expect(parseSeasonPassState(ANSWER)?.items).toEqual([]);
	});

	test("a reached cell says Claim only while claims are open", () => {
		expect(stateWord("earned", true)).toBe("Claim");
		expect(stateWord("earned", false)).toBe("Reached");
		expect(stateWord("claimed", false)).toBe("Claimed");
		expect(stateWord("locked", false)).toBe("Locked");
	});
});

// On a phone the pass head keeps its height: it hides its overflow (so its
// smallest size is 0), and with auto rows inside the sheet's 100svh cap its
// row was squeezed to the close bar; the show card then covered the title,
// the level and the levels chip. The sheet's rows are as tall as their
// content and the sheet scrolls.
describe("the pass sheet on a phone", () => {
	test("sizes every row to its content", () => {
		const css = readFileSync(
			join(import.meta.dir, "../styles/season-pass/phone.css"),
			"utf8"
		);
		const sheet = css.match(SHEET_RULE)?.[1] ?? "";
		expect(sheet).toContain("grid-auto-rows: max-content;");
	});
});
