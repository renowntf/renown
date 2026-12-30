import { describe, expect, test } from "bun:test";

import {
	customTitleRefusal,
	customTitleSaveProblem,
	shownCustomTitle,
} from "./custom-title";

// The words a merc may put on their own title (#282). Every one is made up.

describe("the custom title's filter", () => {
	test("ordinary words pass", () => {
		for (const words of [
			"Robot Repairman",
			"Shiitake Chef",
			"Grape Soda Addict",
			"Badminton Champ",
			"Good Mood",
			"Mad Miner",
			"Fire Tardis",
			"Pootis!",
			"Bonk & Run",
			"Medic, Please",
			"No. 1 Dispenser",
			"Nice Class Pick",
		]) {
			expect(`${words}: ${customTitleSaveProblem(words)}`).toBe(
				`${words}: null`
			);
		}
	});

	test("rude words are refused, also spelled around", () => {
		for (const words of [
			"fuck robots",
			"Fuuuck Bots",
			"fu ck bots",
			"f-u-c-k",
			"Big sh!t",
			"Sh1t Happens",
			"Nazi Bot",
			"H i t l e r",
			"fag!",
			"Raped",
			"n i g g e r",
			"n1gg4",
		]) {
			expect(`${words}: ${customTitleRefusal(words)}`).toContain(
				"will not print that"
			);
		}
	});

	test("words that pass the merc off as staff are refused", () => {
		for (const words of [
			"Admin",
			"Server Admin",
			"4dmin",
			"A d m i n",
			"SuperAdmin",
			"Renown-Mod",
			"Chat Moderator",
			"Renown Staff",
			"Valve Developer",
		]) {
			expect(`${words}: ${customTitleRefusal(words)}`).toContain("staff");
		}
	});

	test("a title of the Catalog cannot be written, only earned or bought", () => {
		for (const words of ["Tank Buster", "tank buster!", "Hired-Gun"]) {
			expect(customTitleSaveProblem(words)).toContain("in the Catalog");
		}
	});

	test("only words that still pass are shown", () => {
		expect(shownCustomTitle("Robot Repairman")).toBe("Robot Repairman");
		// Kept from before a title had this name: it stays.
		expect(shownCustomTitle("Tank Buster")).toBe("Tank Buster");
		expect(shownCustomTitle("Server Admin")).toBeNull();
		expect(shownCustomTitle("")).toBeNull();
		expect(shownCustomTitle(null)).toBeNull();
		expect(shownCustomTitle({ text: "Robot Repairman" })).toBeNull();
	});
});
