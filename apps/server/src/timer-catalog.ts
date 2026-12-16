import {
	EVERY_AOT_ROUTE,
	MVM_MISSIONS,
	type RenownAdminConfig,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";

// The mission catalog, by the mission id a game server reports.

export interface CatalogMission {
	mapId: string;
	title: string;
	waves: number;
}

function runMissionId(popfile: string): string {
	return popfile.toLowerCase().replaceAll(/[^a-z0-9_-]/g, "-");
}

const CATALOG: ReadonlyMap<string, CatalogMission> = new Map(
	[
		...EVERY_AOT_ROUTE.map((route) => ({
			mapId: route.mapId,
			popfile: route.popfile,
			title: route.label,
			waves: route.waves,
		})),
		...WORKSHOP_MISSIONS.map((mission) => ({
			mapId: mission.mapId,
			popfile: mission.popfile,
			title: mission.name,
			waves: mission.waves,
		})),
		...MVM_MISSIONS.map((mission) => ({
			mapId: mission.mapId,
			popfile: mission.popfile,
			title: mission.name,
			waves: mission.waves,
		})),
	].map((mission): [string, CatalogMission] => [
		runMissionId(mission.popfile),
		{ mapId: mission.mapId, title: mission.title, waves: mission.waves },
	])
);

/** The catalog entry of a mission id, if the catalog knows it. */
export function catalogMission(missionId: string): CatalogMission | undefined {
	return CATALOG.get(missionId);
}

export function timerMissionTitle(missionId: string): string {
	return CATALOG.get(missionId)?.title ?? missionId;
}

/** The missions of the catalog switched on in the configuration. */
export function enabledCatalogMissions(
	config: RenownAdminConfig
): { mapId: string; missionId: string; title: string; waves: number }[] {
	const maps = new Set(config.enabledMapIds);
	const missions = new Set(config.enabledMissionIds);
	const seen = new Set<string>();
	return [...MVM_MISSIONS, ...WORKSHOP_MISSIONS].flatMap((mission) => {
		const missionId = runMissionId(mission.popfile);
		if (
			!(maps.has(mission.mapId) && missions.has(mission.popfile)) ||
			seen.has(missionId)
		) {
			return [];
		}
		seen.add(missionId);
		return [
			{
				mapId: mission.mapId,
				missionId,
				title: mission.name,
				waves: mission.waves,
			},
		];
	});
}
