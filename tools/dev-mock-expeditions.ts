import type { ActivityServer } from "../packages/game-data/src/index";

// Example free-for-all Expedition servers for the dev mock API: public
// servers of up to 30 mercs and where they run, for the Expeditions card. Example data only. 203.0.113.0/24 is a documentation
// range, so Join now opens Steam but never reaches a real game server.

export function expeditionExampleServers(
	mapIds: readonly string[]
): ActivityServer[] {
	const map = (index: number) =>
		mapIds[index % Math.max(1, mapIds.length)] ?? "mvm_bigrock";
	const base = {
		maxPlayers: 30,
		members: [],
		mode: "expedition" as const,
		playlistId: "expeditions" as const,
		status: "live" as const,
	};
	return [
		{
			...base,
			connectAddress: "203.0.113.11:27015",
			id: "example-expeditions-nuremberg",
			label: "Example Expeditions | Nuremberg",
			location: "nbg1",
			mapId: map(0),
			mission: "Endless survival",
			players: 17,
		},
		{
			...base,
			connectAddress: "203.0.113.13:27015",
			id: "example-expeditions-helsinki",
			label: "Example Expeditions | Helsinki",
			location: "hel1",
			mapId: map(1),
			mission: "Endless survival",
			players: 4,
		},
		{
			...base,
			connectAddress: "203.0.113.14:27015",
			id: "example-expeditions-falkenstein",
			label: "Example Expeditions | Falkenstein",
			location: "fsn1",
			mapId: map(2),
			mission: "Endless survival",
			players: 30,
		},
	];
}
