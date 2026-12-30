import { describe, expect, test } from "bun:test";

import { callUpWords, noCallUpWords } from "./call-up-words";

// Example data only: the merc is made up.
const RECRUITING = /enlist|recruit/i;

describe("a call-up link's words", () => {
	test("once play is open nobody is asked to enlist or promised a credit", () => {
		for (const name of ["Example Sergeant", null]) {
			for (const words of Object.values(callUpWords(true, name))) {
				expect(words).not.toMatch(RECRUITING);
			}
		}
		for (const words of Object.values(noCallUpWords(true))) {
			expect(words).not.toMatch(RECRUITING);
		}
		expect(noCallUpWords(true).href).toBe("/play");
	});

	test("before that it calls the friend to enlist, for the sender's credit", () => {
		expect(callUpWords(false, "Example Sergeant").description).toBe(
			"Example Sergeant called you up for Renown, co-op Mann vs. Machine for TF2. Enlist with Steam to join their squad, earn XP and get them their recruiter credit."
		);
		expect(callUpWords(false, null).description).toBe(
			"A friend called you up for Renown, co-op Mann vs. Machine for TF2. Enlist with Steam to hold your place, earn XP and get them their recruiter credit."
		);
		expect(noCallUpWords(false).href).toBe("/enlist");
	});

	test("the title names the sender when the API knows them", () => {
		for (const open of [true, false]) {
			expect(callUpWords(open, "Example Sergeant").title).toBe(
				"Example Sergeant called you up"
			);
			expect(callUpWords(open, null).title).toBe("You've been called up");
		}
	});
});
