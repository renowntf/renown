import { describe, expect, test } from "bun:test";

import { resolveLoadout } from "../../../tools/robot-loadout";
import {
	buildRoster,
	rosterDifferences,
} from "../../../tools/robot-roster/build";
import {
	findTfDir,
	readRosterSource,
} from "../../../tools/robot-roster/source";
import { MVM_MISSIONS } from "../src/mvm-missions";
import type { MvmRobotDefinition } from "../src/mvm-robots";
import { MVM_ROBOTS_GENERATED } from "../src/mvm-robots.generated";

// The roster (with every robot's loadout) is generated from TF2's own files
// by tools/robot-roster.ts. Where this machine has TF2 (TF2_TF_DIR, else the
// Steam install on E:), building it again must give the committed file.

const tfDir = findTfDir();

describe("the robot roster is TF2's", () => {
	test.skipIf(!tfDir)(
		"regenerating from the stock popfiles and items_game.txt gives the committed roster",
		() => {
			const { loadouts, read } = readRosterSource(tfDir as string);
			const built = buildRoster(MVM_MISSIONS, read, (bot) =>
				resolveLoadout(loadouts, bot)
			);
			expect(rosterDifferences(built, MVM_ROBOTS_GENERATED)).toEqual([]);
		}
	);

	test("a committed roster that differs from TF2's files is caught", () => {
		const knight = MVM_ROBOTS_GENERATED.find(
			(row) => row.id === "giant-demoknight"
		) as MvmRobotDefinition;
		const stale = MVM_ROBOTS_GENERATED.map((row) =>
			row === knight && knight.loadout
				? { ...row, loadout: { ...knight.loadout, held: "primary" } }
				: row
		);
		expect(rosterDifferences(MVM_ROBOTS_GENERATED, stale)).toEqual([
			"giant-demoknight: loadout differ",
		]);
		expect(rosterDifferences(MVM_ROBOTS_GENERATED, stale.slice(1))).toContain(
			`${MVM_ROBOTS_GENERATED[0]?.id}: not in the committed roster`
		);
	});

	test("every robot but the Tank carries a loadout with a weapon in hand", () => {
		const without = MVM_ROBOTS_GENERATED.filter(
			(row) => row.kind !== "tank" && !row.loadout?.held
		).map((row) => row.id);
		expect(without).toEqual([]);
	});
});
