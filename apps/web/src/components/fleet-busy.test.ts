import { describe, expect, test } from "bun:test";
import type { PartyLobbyPlaylist, PartyStatus } from "@renown/game-data";

import { entriesPlaylistIds, fleetBusyNote } from "@/components/fleet-busy";

// The queue's line when the server cap is reached (fleet-busy.ts).

function lobbyOf(
	...playlists: Partial<PartyLobbyPlaylist>[]
): PartyStatus["lobby"] {
	return {
		generatedAt: "2026-12-01T09:00:00.000Z",
		playlists: playlists.map((playlist) => ({
			etaSeconds: null,
			fleet: "busy",
			openSlots: 0,
			playlistId: "missions",
			queued: 0,
			servers: 0,
			...playlist,
		})),
	};
}

describe("the busy line of the queue", () => {
	test("shows when every playlist waited on is busy and full", () => {
		const lobby = lobbyOf(
			{ playlistId: "missions" },
			{ playlistId: "expeditions" }
		);
		expect(fleetBusyNote(lobby, [], true)).toContain("You keep your place");
		expect(fleetBusyNote(lobby, ["missions"], false)).toContain("Queue anyway");
	});

	test("stays away while one playlist waited on can still start or seat", () => {
		const idle = lobbyOf(
			{ playlistId: "missions" },
			{ fleet: "idle", playlistId: "expeditions" }
		);
		expect(fleetBusyNote(idle, [], true)).toBeNull();
		expect(fleetBusyNote(idle, ["missions"], true)).not.toBeNull();
		const room = lobbyOf({ openSlots: 3, playlistId: "missions" });
		expect(fleetBusyNote(room, ["missions"], true)).toBeNull();
		expect(fleetBusyNote(lobbyOf(), [], true)).toBeNull();
	});

	test("reads the playlists of queue entries once each", () => {
		expect(
			entriesPlaylistIds([
				"missions:mvm_decoy_advanced.pop",
				"missions:mvm_coaltown_advanced.pop",
				"expeditions:any",
				"nonsense",
			])
		).toEqual(["missions", "expeditions"]);
	});
});
