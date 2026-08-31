import { mkdir, writeFile } from "node:fs/promises";

import {
	getDailyMapCycle,
	getDailyRotation,
	getWeeklyMissionCycle,
	getWeeklyRotation,
} from "../packages/game-data/src/index.ts";

const outputDirectory = process.argv[2] ?? "game/tf/rotations";
const requestedDate = process.argv[3];
const rotationDate = requestedDate
	? new Date(`${requestedDate}T00:00:00Z`)
	: new Date();

if (Number.isNaN(rotationDate.valueOf())) {
	throw new Error(`Invalid rotation date: ${requestedDate}`);
}

const daily = getDailyRotation(rotationDate);
const weekly = getWeeklyRotation(rotationDate);
const dailyPool = getDailyMapCycle().map((map) => map.id);
const weeklyPool = getWeeklyMissionCycle().map((contract) => contract.mapId);

function uniqueMapIds(ids: readonly string[]): string[] {
	return [...new Set(ids)];
}

const expeditionMapCycle = uniqueMapIds([daily.map.id, ...dailyPool]);
const missionMapCycle = uniqueMapIds([
	weekly.map.id,
	daily.map.id,
	...weeklyPool,
	...dailyPool,
]);

await mkdir(outputDirectory, { recursive: true });
await writeFile(
	`${outputDirectory}/mapcycle_expeditions.txt`,
	`${expeditionMapCycle.join("\n")}\n`,
	"utf8"
);
await writeFile(
	`${outputDirectory}/mapcycle_missions.txt`,
	`${missionMapCycle.join("\n")}\n`,
	"utf8"
);
await writeFile(
	`${outputDirectory}/rotation.json`,
	`${JSON.stringify(
		{
			date: rotationDate.toISOString().slice(0, 10),
			daily: { mapId: daily.map.id, mode: daily.mode },
			expeditions: expeditionMapCycle,
			missions: missionMapCycle,
			weekly: { mapId: weekly.map.id, missionId: weekly.mission.id },
		},
		null,
		2
	)}\n`,
	"utf8"
);

console.log(
	`Generated ${rotationDate.toISOString().slice(0, 10)} rotation: daily=${daily.map.id}, weekly=${weekly.map.id}`
);
