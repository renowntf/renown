import { describe, expect, test } from "bun:test";

import { asksInGame, isGameWindowAgent, seesInGame } from "./in-game";

const TF2_WINDOW =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64; Valve Client/default/1794536281) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.183 Safari/537.36";
const CHROME =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const STEAM_CLIENT =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64; Valve Steam Client/default/1794536281) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.183 Safari/537.36";
const STEAM_OVERLAY =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.183 Safari/537.36 Valve Steam GameOverlay/1734131234";

describe("the game window", () => {
	test("is known by TF2's own user agent only", () => {
		expect(isGameWindowAgent(TF2_WINDOW)).toBe(true);
		expect(isGameWindowAgent(CHROME)).toBe(false);
		expect(isGameWindowAgent(STEAM_CLIENT)).toBe(false);
		expect(isGameWindowAgent(STEAM_OVERLAY)).toBe(false);
	});

	test("is asked for with ?ingame=1", () => {
		expect(asksInGame("?ingame=1")).toBe(true);
		expect(asksInGame("?steam=connected&ingame=1")).toBe(true);
		expect(asksInGame("?runId=srv1-run42&ingame=1")).toBe(true);
		expect(asksInGame("")).toBe(false);
		expect(asksInGame("?ingame=0")).toBe(false);
		expect(asksInGame("?steam=connected")).toBe(false);
	});

	test("holds once seen, on a page with no sign of its own", () => {
		const plain = { search: "", userAgent: CHROME };
		expect(seesInGame({ ...plain, remembered: false })).toBe(false);
		expect(seesInGame({ ...plain, remembered: true })).toBe(true);
		expect(
			seesInGame({ remembered: false, search: "?ingame=1", userAgent: CHROME })
		).toBe(true);
		expect(
			seesInGame({ remembered: false, search: "", userAgent: TF2_WINDOW })
		).toBe(true);
	});
});
