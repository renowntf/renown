import { describe, expect, test } from "bun:test";
import type { ActivityServer } from "@renown/game-data";

import { joinableServer } from "./playlist-data";

// The server the Play button joins. Example data only.

function server(patch: Partial<ActivityServer> = {}): ActivityServer {
	return {
		connectAddress: "203.0.113.5:27015",
		id: "example-1",
		label: "Example Missions 01",
		mapId: "mvm_decoy",
		maxPlayers: 6,
		members: [],
		mission: "",
		mode: "rift",
		players: 4,
		playlistId: "missions",
		status: "live",
		...patch,
	};
}

describe("the server Play joins", () => {
	test("is the busiest one with an open slot", () => {
		const quiet = server({ id: "example-2", players: 1 });
		const full = server({ id: "example-3", players: 6 });
		expect(joinableServer([quiet, full, server()], "missions")?.id).toBe(
			"example-1"
		);
		expect(joinableServer([full], "missions")).toBeNull();
	});

	test("is not one that holds its last slots for mercs who dropped out", () => {
		const held = server({ heldSlots: 2 });
		expect(joinableServer([held], "missions")).toBeNull();
		const quiet = server({ id: "example-2", players: 1 });
		expect(joinableServer([held, quiet], "missions")?.id).toBe("example-2");
		// One of the two is let go: the busier server has room again.
		expect(
			joinableServer([server({ heldSlots: 1 }), quiet], "missions")?.id
		).toBe("example-1");
	});
});
