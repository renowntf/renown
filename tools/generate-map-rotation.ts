import { mkdir, writeFile } from "node:fs/promises";

import {
	getDailyExpeditionRotations,
	getDailyMissionRotation,
	getWeeklyMissionRotations,
} from "../packages/game-data/src/index.ts";
import type { DailyRotation, WeeklyRotation } from "../packages/game-data/src/index.ts";

const outputDirectory = process.argv[2] ?? "game/tf/rotations";
const requestedDate = process.argv[3];
const rotationDate = requestedDate
	? new Date(`${requestedDate}T00:00:00Z`)
	: new Date();

if (Number.isNaN(rotationDate.valueOf())) {
	throw new Error(`Invalid rotation date: ${requestedDate}`);
}

type RotationData = {
	dailyExpeditions: readonly DailyRotation[];
	dailyMission: DailyRotation;
	weeklyMissions: readonly WeeklyRotation[];
};

async function loadRotationData(): Promise<RotationData> {
	const portalUrl = process.env.RENOWN_ROTATION_URL;
	if (!portalUrl) {
		return {
			dailyExpeditions: getDailyExpeditionRotations(rotationDate),
			dailyMission: getDailyMissionRotation(rotationDate),
			weeklyMissions: getWeeklyMissionRotations(rotationDate),
		};
	}
	const response = await fetch(portalUrl, {
		headers: { Accept: "application/json" },
	});
	if (!response.ok) {
		throw new Error(`Rotation API returned HTTP ${response.status}`);
	}
	const snapshot = (await response.json()) as RotationData;
	if (
		!Array.isArray(snapshot.dailyExpeditions) ||
		!snapshot.dailyMission ||
		!Array.isArray(snapshot.weeklyMissions)
	) {
		throw new Error("Rotation API returned an incomplete operation snapshot");
	}
	return snapshot;
}

const { dailyExpeditions, dailyMission, weeklyMissions } =
	await loadRotationData();

function uniqueMapIds(ids: readonly string[]): string[] {
	return [...new Set(ids)];
}

const expeditionMapCycle = uniqueMapIds(
	dailyExpeditions.map((rotation) => rotation.map.id)
);
const missionMapCycle = uniqueMapIds([
	dailyMission.map.id,
	...weeklyMissions.map((rotation) => rotation.map.id),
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
			daily: {
				expeditions: dailyExpeditions.map((rotation) => rotation.map.id),
				mission: dailyMission.map.id,
			},
			expeditions: expeditionMapCycle,
			missions: missionMapCycle,
			weekly: weeklyMissions.map((rotation) => ({
				mapId: rotation.map.id,
				missionId: rotation.mission.id,
			})),
		},
		null,
		2
	)}\n`,
	"utf8"
);

console.log(
	`Generated ${rotationDate.toISOString().slice(0, 10)} rotation: expeditions=${expeditionMapCycle.join(",")}, mission=${dailyMission.map.id}, weekly=${missionMapCycle.join(",")}`
);
