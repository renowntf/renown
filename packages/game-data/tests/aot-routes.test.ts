import { describe, expect, test } from "bun:test";

import { AOT_ROUTES } from "../src";

// Each AOT route links to its population file in the AOT repository. The
// links once pointed at aot/assets/_popfiles/output, a folder the repository
// does not have; the server loads scripts/population/<file>.pop. A shared
// file has no map in front of its name (AOT_GetPopfileLoadName in the AOT
// plugin), so Big Apple Barricade on pl_upward is int_big_apple_barricade.pop.
const POPULATION =
	"https://github.com/AttackOnTeufort/AOT/blob/master/scripts/population/";

describe("AOT route population links", () => {
	test("every link is a .pop file in scripts/population", () => {
		for (const route of AOT_ROUTES) {
			expect(route.sourceUrl.startsWith(POPULATION)).toBe(true);
			expect(route.sourceUrl.endsWith(".pop")).toBe(true);
		}
	});

	test("the file is the popfile, or the popfile without its map in front", () => {
		for (const route of AOT_ROUTES) {
			const file = route.sourceUrl.slice(POPULATION.length, -".pop".length);
			expect([
				route.popfile,
				route.popfile.slice(route.mapId.length + 1),
			]).toContain(file);
		}
	});

	test("Big Apple Barricade links to the shared file AOT loads", () => {
		const route = AOT_ROUTES.find(
			(item) => item.id === "upward-big-apple-barricade"
		);
		expect(route?.sourceUrl).toBe(`${POPULATION}int_big_apple_barricade.pop`);
	});
});

// The records pages once called every AOT route Advanced. The tier is in the
// popfile's name after the map: koth_viaduct_exp_cataclysm is Expert.
describe("AOT route difficulty", () => {
	test("each route takes the tier its popfile names", () => {
		const byId = Object.fromEntries(
			AOT_ROUTES.map((route) => [route.id, route.difficulty])
		);
		expect(byId).toEqual({
			"badlands-machine-massacre": "advanced",
			"foundry-bone-shaker": "advanced",
			"twofort-overclock": "advanced",
			"upward-big-apple-barricade": "intermediate",
			"viaduct-cataclysm": "expert",
		});
	});
});
