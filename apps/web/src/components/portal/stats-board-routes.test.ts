import { describe, expect, test } from "bun:test";
import {
	isCatalogStatKey,
	LEVEL_CLASSES,
	levelBoard,
	STAT_SCOPES,
	weaponsOfClass,
} from "@renown/game-data";

import { type LevelBoardRoute, levelBoardRoute } from "../level-boards-view";
import { statPickerGroups } from "../mvm-stats-view";

// R-13: every Stats board the site offers is one the API answers, so no
// board says it is "not open yet". The server refuses a level board that
// game-data's levelBoard cannot make (level-boards-store isLevelBoardTarget)
// and a stat board whose stat is not a catalog stat (routes/mvm-stats.ts).

function everyLevelRoute(): LevelBoardRoute[] {
	return LEVEL_CLASSES.flatMap((entry) => [
		levelBoardRoute("class", entry.id),
		levelBoardRoute("classes", entry.id),
		levelBoardRoute("quartermaster", entry.id),
		...weaponsOfClass(entry.id).map((weapon) =>
			levelBoardRoute("weapon", entry.id, weapon.id)
		),
	]);
}

describe("every Stats board has its route", () => {
	test("each level board the pickers offer is one the server makes", () => {
		const refused = everyLevelRoute().filter(
			(route) =>
				levelBoard(
					route.scope,
					{
						classId: route.scope === "weapon" ? undefined : route.classId,
						weaponId: route.weaponId ?? undefined,
					},
					[]
				) === null
		);
		expect(refused).toEqual([]);
	});

	test("each stat on the stat board picker is a catalog stat", () => {
		const stats = statPickerGroups().flatMap((group) =>
			group.stats.map((entry) => entry.id)
		);
		expect(stats.length).toBeGreaterThan(0);
		expect(stats.filter((stat) => !isCatalogStatKey(stat))).toEqual([]);
		expect(STAT_SCOPES).toEqual(["career", "season"]);
	});
});
