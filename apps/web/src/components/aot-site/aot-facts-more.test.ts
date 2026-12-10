import { describe, expect, test } from "bun:test";
import { AOT_ROUTES, EXPEDITION_AOT_MAPS } from "@renown/game-data";

import { timerMissionId } from "@/components/records-routes";
import { missionByTimerId } from "@/lib/share-data";

import {
	expeditionLiveStops,
	STOP_MAPS,
	type StopMission,
	stopMission,
} from "./aot-facts-more";

function stop(stopId: string): StopMission {
	const mission = stopMission(stopId);
	if (!mission) {
		throw new Error(`no mission at ${stopId}`);
	}
	return mission;
}

// The Attack on Teufort page's ticket stubs and the AOT records pages. The
// stub once left out a wave with no plain robots, so Bone Shaker (8 waves,
// the last one boss) read "7 waves"; the records pages called every AOT
// mission Advanced, Cataclysm (exp) and Big Apple Barricade (int) too.

describe("AOT ticket stubs", () => {
	test("every stop shows all of its mission's waves", () => {
		for (const stopId of Object.keys(STOP_MAPS)) {
			const mission = stop(stopId);
			expect(mission.waves).toHaveLength(mission.route.waves);
			for (const wave of mission.waves) {
				expect(wave.robots).toBeGreaterThan(0);
			}
		}
	});

	test("Bone Shaker's last wave is its boss", () => {
		const mission = stop("foundry");
		expect(mission.route.label).toBe("Bone Shaker");
		expect(mission.waves).toHaveLength(8);
		expect(mission.waves.at(-1)?.robots).toBe(1);
	});

	test("the stub names the route's own difficulty", () => {
		expect(stop("viaduct").difficulty).toBe("Expert");
		expect(stop("upward").difficulty).toBe("Intermediate");
		expect(stop("2fort").difficulty).toBe("Advanced");
	});
});

// The Expedition ticket once listed maps still waiting on the AOT test suite
// as the next stops: a promise of unshipped work. It names only live stops.
describe("AOT Expedition ticket", () => {
	test("lists only the maps that passed the AOT test suite", () => {
		const live = EXPEDITION_AOT_MAPS.filter((map) => map.suite === "pass");
		expect(expeditionLiveStops()).toHaveLength(live.length);
		expect(expeditionLiveStops()).toContain("Badlands");
		for (const map of EXPEDITION_AOT_MAPS) {
			if (map.suite !== "pass") {
				const stopId = Object.entries(STOP_MAPS).find(
					([, mapId]) => mapId === map.mapId
				)?.[0];
				expect(expeditionLiveStops().map((s) => s.toLowerCase())).not.toContain(
					stopId ?? map.mapId
				);
			}
		}
	});
});

describe("AOT records pages", () => {
	test("each route's records page carries its own difficulty", () => {
		for (const route of AOT_ROUTES) {
			const facts = missionByTimerId(timerMissionId(route.popfile));
			expect(facts?.name).toBe(route.label);
			expect(facts?.difficulty).toBe(route.difficulty);
		}
		const cataclysm = AOT_ROUTES.find((route) => route.label === "Cataclysm");
		expect(cataclysm?.difficulty).toBe("expert");
	});
});
