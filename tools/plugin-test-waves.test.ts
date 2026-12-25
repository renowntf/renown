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

test("a WaveSpawn without robots is a pause the wave waits for", async () => {
	const first = spawn("Name a");
	const pause = (fields: string) => `WaveSpawn { ${fields} }`;
	const waves = [
		`${first} ${spawn("Name b WaitForAllSpawned a")}`,
		`${first} ${pause("Name p WaitForAllSpawned a WaitBeforeStarting 40")} ${spawn("WaitForAllSpawned p")}`,
		// At the end it holds the wave open, unless it is support.
		`${first} ${pause("WaitForAllSpawned a WaitBeforeStarting 40")}`,
		`${first} ${pause("WaitForAllSpawned a WaitBeforeStarting 40 Support Limited")}`,
	];
	const from = join(root, "adv_pause.pop");
	await writeFile(
		from,
		`WaveSchedule { ${waves.map((wave) => `Wave { ${wave} }`).join(" ")} }`
	);
	const text = waveSchedulesText([
		{ from, to: "scripts/population/adv_pause.pop" },
	]);
	expect(text).toContain(
		'"adv_pause" { "1" "201" "2" "241" "3" "140" "4" "100" }'
	);
});
