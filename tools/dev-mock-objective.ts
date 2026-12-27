// Example Raid, Escort, Civilian, Defend the Fort and Gauntlet servers for the
// dev mock (dev-mock-api.ts): one of each on the first map of today's window,
// so the mission board, the field map and the lobby show mercs on these
// playlists. Example data only.

import type {
	ActivityServer,
	PortalSnapshot,
} from "../packages/game-data/src/index";

const OBJECTIVE_SERVERS = [
	{
		address: "203.0.113.13:27015",
		members: ["Example Soldier", "Example Engie", "Example Medic"],
		mission: "Point B · 2 of 5",
		playlistId: "raid",
	},
	{
		address: "203.0.113.14:27015",
		members: ["Example Scout", "Example Heavy"],
		mission: "Leg 2 of 3",
		playlistId: "escort",
	},
	{
		address: "203.0.113.15:27015",
		members: ["Example Demoman", "Example Pyro", "Example Sniper", "Example Spy"],
		mission: "Wave 7 · Spare Parts 2",
		playlistId: "gauntlet",
	},
	{
		address: "203.0.113.16:27015",
		members: ["Example Medic Two", "Example Heavy Two"],
		mission: "3 Engineers up",
		playlistId: "civilian",
	},
	{
		address: "203.0.113.17:27015",
		members: ["Example Soldier Two", "Example Engie Two", "Example Pyro Two"],
		mission: "Fort holding",
		playlistId: "fort",
	},
] as const;

export function objectiveExampleServers(
	snapshot: Pick<PortalSnapshot, "playlists">
): ActivityServer[] {
	return OBJECTIVE_SERVERS.flatMap((server) => {
		const state = snapshot.playlists.find(
			(candidate) => candidate.playlist.id === server.playlistId
		);
		const entry = state?.current.entries[0];
		if (!state || !entry) {
			return [];
		}
		return [
			{
				connectAddress: server.address,
				id: `example-${server.playlistId}-chicago`,
				label: `Example ${state.playlist.label} | Chicago`,
				mapId: entry.mapId,
				maxPlayers: state.playlist.maxPlayers,
				members: server.members.map((displayName) => ({
					displayName,
					status: "In game",
				})),
				mission: server.mission,
				mode: "expedition",
				players: server.members.length,
				playlistId: server.playlistId,
				status: "live",
			},
		];
	});
}
