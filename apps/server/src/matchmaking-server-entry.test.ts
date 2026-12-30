import { describe, expect, test } from "bun:test";
import type { PlaylistEntry } from "@renown/game-data";

import { serverEntry } from "./matchmaking";

// Example data only, with names as the schedule and the plugin write them:
// without ".pop".

function entry(popfile: string | null): PlaylistEntry {
	return {
		aotRouteId: null,
		aotSide: null,
		contractId: null,
		difficulty: "advanced",
		id: `missions:${popfile}`,
		mapId: "mvm_decoy",
		mapLabel: "mvm_decoy",
		mode: "rift",
		objective: "none",
		popfile,
		startWave: 1,
		subtitle: "",
		title: popfile ?? "",
		waves: 6,
		workshopId: null,
	};
}

describe("serverEntry after the week changed", () => {
	const lastWeek = { map: "mvm_decoy", missionId: "mvm_decoy_advanced" };

	test("last week's mission is not the new one on the same map", () => {
		const entries = [entry("mvm_decoy_advanced2")];
		expect(serverEntry(lastWeek, entries)).toBeUndefined();
		expect(
			serverEntry(
				{ map: "mvm_decoy", missionId: "mvm_decoy_advanced2" },
				entries
			)
		).toBe(entries[0]);
	});

	test("the map still counts when a side names no mission", () => {
		const named = entry("mvm_decoy_advanced2");
		const open = entry(null);
		expect(serverEntry({ map: "mvm_decoy", missionId: "" }, [named])).toBe(
			named
		);
		expect(serverEntry(lastWeek, [open])).toBe(open);
	});
});
