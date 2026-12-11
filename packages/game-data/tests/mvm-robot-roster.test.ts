import { describe, expect, test } from "bun:test";

import { rosterDifferences } from "../../../tools/robot-roster/build";
import { buildRosterWithLines } from "../../../tools/robot-roster/popfile-lines";
import {
	findTfDir,
	readRosterSource,
} from "../../../tools/robot-roster/source";
import { MVM_MISSIONS } from "../src/mvm-missions";
import type { MvmRobotDefinition } from "../src/mvm-robots";
import { MVM_ROBOTS_GENERATED } from "../src/mvm-robots.generated";
import POPFILE_LINES from "./mvm-robot-popfile.generated.json";

// The roster (with every robot's loadout) is generated from TF2's own files
// by tools/robot-roster.ts. Where this machine has TF2 (TF2_TF_DIR, else the
// Steam install on E:), building it again must give the committed file, and
// the template lines behind each loadout (mvm-robot-popfile.generated.json,
// which mvm-robot-popfile.test.ts checks every loadout against).

const tfDir = findTfDir();

describe("the robot roster is TF2's", () => {
	test.skipIf(!tfDir)(
		"regenerating from the stock popfiles and items_game.txt gives the committed roster and its popfile lines",
		() => {
			const { loadouts, read } = readRosterSource(tfDir as string);
			const { lines, rows } = buildRosterWithLines(
				MVM_MISSIONS,
				read,
				loadouts
			);
			expect(rosterDifferences(rows, MVM_ROBOTS_GENERATED)).toEqual([]);
			expect(JSON.parse(JSON.stringify(lines))).toEqual(POPFILE_LINES);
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
