// Weapon looks' part of the plugin test's fixtures (plugin-test-fixtures.ts):
// game-data's Australium weapons (the items with a gold style), the sheens'
// numbers and the killstreak tier a sheen is worn with, for
// scripting/renown/weapon_looks_tests.inc to check the plugin's mirror
// against.

import {
	AUSTRALIUM_WEAPONS,
	australiumGoldItems,
	SHEEN_KILLSTREAK_TIER,
	sheens,
} from "../packages/game-data/src/index";

export function weaponLookFixtureLines(
	kvString: (value: string) => string
): string[] {
	const sheenNumbers = sheens.map((item) => item.sheen ?? 0);
	return [
		'\t"weapon_looks"',
		"\t{",
		`\t\t"gold_items"\t${kvString(AUSTRALIUM_WEAPONS.flatMap(australiumGoldItems).join(","))}`,
		`\t\t"sheens"\t${kvString(sheenNumbers.join(","))}`,
		`\t\t"killstreak"\t"${SHEEN_KILLSTREAK_TIER}"`,
		"\t}",
	];
}
