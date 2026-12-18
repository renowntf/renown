// Robot heads' part of the plugin test's fixtures (plugin-test-fixtures.ts):
// game-data's head sizes, drop chances (also a charged robot's), pickup time,
// contract event and sack limit, for scripting/renown/heads_tests.inc to
// check the plugin's mirror against.

import {
	HEAD_LIMITS,
	HEAD_PICKUP_EVENT,
	HEAD_PICKUP_SECONDS,
	HEAD_SIZE_RULES,
	HEAD_SIZES,
	headDropChance,
	ROBOT_CHARGE_CLASSES,
} from "../packages/game-data/src/index";

export function headFixtureLines(
	kvString: (value: string) => string
): string[] {
	const lines = ['\t"robot_heads"', "\t{", '\t\t"drop_permille"', "\t\t{"];
	for (const size of HEAD_SIZES) {
		// The plugin rolls in thousandths: 6% is 60.
		const permille = Math.round(HEAD_SIZE_RULES[size].dropChance * 1000);
		lines.push(`\t\t\t${kvString(size)}\t"${permille}"`);
	}
	// A charged robot's chance, by size and charge class: the key is the size
	// and the class's place in ROBOT_CHARGE_CLASSES, which is the plugin's
	// RenownTier (0 stock to 3 Cursed).
	lines.push("\t\t}", '\t\t"charged_drop_permille"', "\t\t{");
	for (const size of HEAD_SIZES) {
		ROBOT_CHARGE_CLASSES.forEach((charge, tier) => {
			const permille = Math.round(headDropChance(size, charge.id) * 1000);
			lines.push(`\t\t\t${kvString(`${size}_${tier}`)}\t"${permille}"`);
		});
	}
	lines.push(
		"\t\t}",
		`\t\t"pickup_seconds"\t"${HEAD_PICKUP_SECONDS}"`,
		`\t\t"sack_kinds"\t"${HEAD_LIMITS.sack}"`,
		`\t\t"event"\t${kvString(HEAD_PICKUP_EVENT)}`,
		`\t\t"sizes"\t${kvString(HEAD_SIZES.join(","))}`,
		"\t}"
	);
	return lines;
}
