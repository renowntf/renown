import { describe, expect, test } from "bun:test";

import type { PlaylistId } from "../src";
import { MVM_MISSIONS, RAID_POINTS } from "../src";
import { playlistEntry } from "../src/playlist-entries";

// A board entry's subtitle counts the mission's waves. Caliginous Caper has
// one, and the board once read "1 waves · Ghost Town".

function subtitle(
	popfile: string,
	playlistId: PlaylistId = "missions",
	mode: "rift" | "expedition" = "rift"
): string {
	const mission = MVM_MISSIONS.find((entry) => entry.popfile === popfile);
	if (!mission) {
		throw new Error(`no mission ${popfile}`);
	}
	return playlistEntry(playlistId, { kind: "stock", mission }, mode, null, 1)
		.subtitle;
}

describe("playlist entry subtitle", () => {
	test("a one-wave mission says 1 wave", () => {
		expect(subtitle("mvm_ghost_town")).toBe("1 wave · Ghost Town");
	});

	test("other missions count their waves", () => {
		expect(subtitle("mvm_decoy")).toBe("8 waves · Decoy");
	});

	test("an Expedition on an MvM map names the Full Roster", () => {
		expect(subtitle("mvm_decoy", "expeditions", "expedition")).toBe(
			"Endless Full Roster · Decoy"
		);
		// Raid keeps its own goal there.
		expect(subtitle("mvm_decoy", "raid", "expedition")).toBe(
			`${RAID_POINTS} points · Decoy`
		);
	});
});
