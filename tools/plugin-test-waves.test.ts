import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { waveSchedulesText } from "./plugin-test-waves";

let root = "";

beforeAll(async () => {
	root = await mkdtemp(join(tmpdir(), "renown-waves-test-"));
});

afterAll(() => rm(root, { force: true, recursive: true }));

const spawn = (fields: string) =>
	`WaveSpawn { ${fields} TotalCount 3 SpawnCount 1 MaxActive 3 WaitBeforeStarting 0 WaitBetweenSpawns 50 TFBot { Class Scout } }`;

test("each wave's schedule by mission; a wave that never finishes is left out", async () => {
	const stuck = `Wave { ${spawn("Name a WaitForAllDead b")} ${spawn("Name b WaitForAllDead a")} }`;
	const mission = `#base robot_standard.pop\nWaveSchedule { ${stuck} Wave { ${spawn("Name c")} } }`;
	const from = join(root, "adv_test.pop");
	await writeFile(from, mission);
	const text = waveSchedulesText([
		{ from, to: "scripts/population/Adv_Test.pop" },
		{ from: "aot.cfg", to: "cfg/sourcemod/aot.cfg" },
	]);
	expect(text).toContain('"WaveSchedules"\n{\n');
	expect(text).toMatch(/^\t"adv_test" \{ "2" "\d+" \}$/m);
});
