import { describe, expect, test } from "bun:test";

import { MVM_MISSIONS } from "../src";
import { playlistEntry } from "../src/playlist-entries";

// A board entry's subtitle counts the mission's waves. Caliginous Caper has
// one, and the board once read "1 waves · Ghost Town".

function subtitle(popfile: string): string {
	const mission = MVM_MISSIONS.find((entry) => entry.popfile === popfile);
	if (!mission) {
		throw new Error(`no mission ${popfile}`);
	}
	return playlistEntry("missions", { kind: "stock", mission }, "rift", null, 1)
		.subtitle;
}

describe("playlist entry subtitle", () => {
	test("a one-wave mission says 1 wave", () => {
		expect(subtitle("mvm_ghost_town")).toBe("1 wave · Ghost Town");
	});

	test("other missions count their waves", () => {
		expect(subtitle("mvm_decoy")).toBe("8 waves · Decoy");
	});
});
