import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";

import {
	baseTexts,
	iconUpdate,
	manifestPopfiles,
	manifestWith,
	missionsWith,
} from "../../../tools/workshop-import/icons";
import { WORKSHOP_MISSIONS, workshopMissionFile } from "../src/index";

const wave = (giantIcon: string) =>
	Buffer.from(
		`WaveSchedule
{
	Wave
	{
		WaveSpawn { TotalCount 52 TFBot { Class Soldier ClassIcon soldier Name "Caf\xe9" } }
		WaveSpawn { TotalCount 3 TFBot { Class Soldier ClassIcon ${giantIcon} Attributes MiniBoss } }
	}
}
`,
		"latin1"
	);
const hashOf = (bytes: Buffer) =>
	createHash("sha256").update(bytes).digest("hex");

const [first, second] = WORKSHOP_MISSIONS;
if (!(first && second)) {
	throw new Error("The catalog is empty");
}
const name = workshopMissionFile(first);
const otherName = workshopMissionFile(second);
const before = wave("soldier");
const after = wave("soldier_giant");
const other = "a".repeat(64);
const manifest = `${other}  apps/web/public/assets/tf2/x.webp
${hashOf(before)}  game/tf/scripts/population/${name}.pop
${other}  game/tf/scripts/population/${otherName}.pop
`;

describe("the icons command", () => {
	test("changes only the giant's picture, byte for byte", () => {
		const update = iconUpdate(name, before);
		expect(update?.bytes.equals(after)).toBe(true);
		expect(update?.from).toBe(hashOf(before));
		expect(update?.to).toBe(hashOf(after));
	});

	test("a file that has the pictures is left alone, so a second run does nothing", () => {
		expect(iconUpdate(name, after)).toBeNull();
	});

	test("a giant whose template is in a file the mission builds on counts too", () => {
		const mission = Buffer.from(`#base robot_giant.pop
#base robot_near.pop
WaveSchedule
{
	Wave
	{
		WaveSpawn { TotalCount 9 TFBot { Class Medic ClassIcon medic } }
		WaveSpawn { TotalCount 1 TFBot { Template T_Big_Medic } }
	}
}
`);
		const files = new Map([
			["mission", mission],
			["robot_near", Buffer.from("#base robot_far.pop\nWaveSchedule { }\n")],
			[
				"robot_far",
				Buffer.from(
					"WaveSchedule { Templates { T_Big_Medic { Class Medic ClassIcon medic Attributes MiniBoss } } }\n"
				),
			],
		]);
		const bases = baseTexts("mission", files);
		expect(bases).toHaveLength(2);
		expect(iconUpdate("mission", mission)).toBeNull();
		expect(iconUpdate("mission", mission, bases)?.bytes.toString()).toBe(
			mission
				.toString()
				.replace("T_Big_Medic }", "T_Big_Medic ClassIcon medic_giant }")
		);
	});

	test("the manifest gets the new hash on the same line", () => {
		const update = iconUpdate(name, before);
		const changed = manifestWith(manifest, update ? [update] : []);
		expect(changed).toBe(manifest.replace(hashOf(before), hashOf(after)));
		expect(manifestPopfiles(changed)).toEqual(
			new Map([
				[name, hashOf(after)],
				[otherName, other],
			])
		);
	});

	test("the catalog gets the new size and hash, for that mission only", () => {
		const update = iconUpdate(name, before);
		const [changed, same] = missionsWith(
			[first, second],
			update ? [update] : []
		);
		expect(changed).toEqual({
			...first,
			bytes: after.length,
			sha256: hashOf(after),
		});
		expect(same).toBe(second);
	});
});
