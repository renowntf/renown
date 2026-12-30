import { describe, expect, test } from "bun:test";

import { WORKSHOP_MAPS } from "./workshop";
import {
	creatorHref,
	findWorkshopCreator,
	WORKSHOP_CREATORS,
	workshopMapsMadeBy,
} from "./workshop-creators";
import {
	parseSubmissionInput,
	submissionProblem,
	workshopIdIn,
	workshopPicture,
	workshopTitle,
} from "./workshop-submissions";

// The people behind the Workshop catalog, and the form that takes an item.

const STEAM_64 = /^7656119[0-9]{10}$/;

describe("the creators of the catalog", () => {
	test("every map names the Steam account of each author it has", () => {
		for (const map of WORKSHOP_MAPS) {
			expect(map.authorIds).toHaveLength(map.authors.length);
			for (const steamId of map.authorIds) {
				expect(steamId).toMatch(STEAM_64);
			}
		}
	});

	test("each creator is one account with all of their maps", () => {
		expect(WORKSHOP_CREATORS.length).toBeGreaterThan(0);
		expect(new Set(WORKSHOP_CREATORS.map((each) => each.steamId)).size).toBe(
			WORKSHOP_CREATORS.length
		);
		for (const creator of WORKSHOP_CREATORS) {
			expect(findWorkshopCreator(creator.steamId)).toBe(creator);
			expect(workshopMapsMadeBy(creator.steamId)).toEqual(
				WORKSHOP_MAPS.filter((map) =>
					map.authorIds.includes(creator.steamId)
				).map((map) => map.id)
			);
		}
	});

	test("a merc who made nothing is no creator", () => {
		expect(findWorkshopCreator("76561198000000001")).toBeUndefined();
		expect(workshopMapsMadeBy("76561198000000001")).toEqual([]);
		expect(creatorHref("76561198000000001")).toBe(
			"/creators/76561198000000001"
		);
	});
});

describe("the address of a Workshop item", () => {
	test("is read however it was copied", () => {
		for (const link of [
			"3012345678",
			" https://steamcommunity.com/sharedfiles/filedetails/?id=3012345678 ",
			"https://steamcommunity.com/workshop/filedetails/?id=3012345678&searchtext=mvm",
			"http://www.steamcommunity.com/sharedfiles/filedetails/?id=3012345678",
			"steamcommunity.com/sharedfiles/filedetails?id=3012345678",
		]) {
			expect(workshopIdIn(link)).toBe("3012345678");
		}
	});

	test("has to be an item on Steam's own site", () => {
		for (const link of [
			"",
			"12",
			"https://example.test/sharedfiles/filedetails/?id=3012345678",
			"https://steamcommunity.com.example.test/sharedfiles/filedetails/?id=3012345678",
			"https://steamcommunity.com/id/example?id=3012345678",
			"https://steamcommunity.com/sharedfiles/filedetails/",
			null,
			3_012_345_678,
		]) {
			expect(workshopIdIn(link)).toBeNull();
		}
	});
});

describe("the form", () => {
	test("keeps the item and the missions link only", () => {
		expect(
			parseSubmissionInput({
				link: "3012345678",
				missions: "https://example.test/missions",
				title: "Mine",
			})
		).toEqual({
			missions: "https://example.test/missions",
			workshopId: "3012345678",
		});
		expect(parseSubmissionInput({ link: "3012345678" })?.missions).toBeNull();
	});

	test("says what is wrong", () => {
		expect(submissionProblem({ link: "", missions: "" })).toContain(
			"Steam Workshop"
		);
		expect(
			submissionProblem({ link: "3012345678", missions: "javascript:alert(1)" })
		).toContain("https://");
		expect(
			parseSubmissionInput({ link: "3012345678", missions: "ftp://x" })
		).toBeNull();
		expect(submissionProblem({ link: "3012345678", missions: "" })).toBeNull();
	});

	test("takes pictures from Steam's hosts and titles in one line", () => {
		const picture = "https://images.steamusercontent.com/ugc/1/example/";
		expect(workshopPicture(picture)).toBe(picture);
		expect(workshopPicture("https://example.test/a.png")).toBeNull();
		expect(workshopTitle("  Example\n\u202emap ")).toBe("Example map");
	});
});
