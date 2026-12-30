import { beforeEach, expect } from "bun:test";
import {
	newPlayerMission,
	type PlayerMission,
	type PlayerMissionPlayAnswer,
} from "@renown/game-data";

import {
	ada,
	advance,
	database,
	heartbeat,
	request,
	send,
	signIn,
	syncToken,
	type TestMerc,
	useChatRoutes,
} from "./chat-routes-harness";
import { addRow } from "./test-helpers/staff-session";

// What the tests of workshop missions on Renown servers share (#360): two
// servers, one shared mission, and a server that does what it is told.
// Example data only: every merc, server and mission is made up.

const { forgetPlayerMissionRates } = await import("./player-mission-rate");

export const ID = "abcdefghijk1";
export const OTHER_ID = "abcdefghijk2";
export const SERVER = "teufort-01";
export const SPARE = "zz-spare";
export const ADDRESS = "203.0.113.20:27015";
export const MINUTE = 60_000;
export const TITLE = "Example Title of a Maker";
export const MAP = newPlayerMission().map;
/** The mission's name on the game server, as the plugin writes the file. */
export const ON_SERVER = `${MAP}_workshop_${ID}`;

export const playPath = (id = ID) => `/api/renown/player-missions/${id}/play`;
export const runs = () => database.documents("renown_workshop_runs");
export const runOn = (serverId = SERVER) =>
	runs().find((run) => run._id === serverId);

export function seedMission(
	id = ID,
	fields: Record<string, unknown> = {}
): void {
	const at = new Date();
	const mission: PlayerMission = {
		...newPlayerMission(),
		description: "Example words of a maker",
		title: TITLE,
	};
	addRow("renown_player_missions", {
		_id: id,
		createdAt: at,
		mission,
		owner: "example-maker",
		revision: 1,
		shared: {
			at,
			maker: { name: "Example Maker", steamId: null },
			mission,
			revision: 1,
		},
		takenDown: null,
		updatedAt: at,
		...fields,
	});
}

/** Takes the mission away, as its maker or staff do. */
export function changeMission(fields: Record<string, unknown>): void {
	database.seed(
		"renown_player_missions",
		database
			.documents("renown_player_missions")
			.map((mission) =>
				mission._id === ID ? { ...mission, ...fields } : mission
			)
	);
}

/** A second server of the same playlist. Its plugin is an older one. */
export function seedSpare(fields: Record<string, unknown> = {}): void {
	addRow("renown_server_heartbeats", {
		connectAddress: "203.0.113.21:27015",
		label: "Example Missions 02",
		map: "mvm_decoy",
		maxPlayers: 6,
		missionId: "",
		mode: "rift",
		players: 0,
		playlistId: "missions",
		sequence: 1,
		serverId: SPARE,
		status: "live",
		syncedAt: new Date(),
		...fields,
	});
}

export function seedParty(mercs: TestMerc[]): void {
	const at = new Date();
	addRow("renown_parties", {
		_id: "example-party-1",
		code: "EXAMPLE2",
		createdAt: at,
		expiresAt: new Date(at.getTime() + 60 * MINUTE),
		inviteIds: [],
		invites: [],
		leaderId: mercs[0]?.steamId,
		memberIds: mercs.map((merc) => merc.steamId),
		members: mercs.map((merc) => ({
			activeAt: at,
			displayName: merc.name,
			image: null,
			joinedAt: at,
			seenAt: at,
			steamId: merc.steamId,
			userId: merc.id,
			wants: [],
		})),
		selection: { missionIds: [], playlistId: "missions" },
		updatedAt: at,
	});
}

/** The mercs on the server, as its live report names them. */
export function seedLive(
	mercs: TestMerc[],
	fields: Record<string, unknown> = {}
): void {
	database.seed("renown_live_matches", [
		{
			_id: SERVER,
			phase: "setup",
			steamIds: mercs.map((merc) => merc.steamId),
			syncedAt: new Date(),
			wave: 1,
			...fields,
		},
	]);
}

export interface Told {
	allow?: string[];
	private?: boolean;
	workshop?: { id: string; map: string; order: string } | null;
}

/** A report of the server a moment later, and what it is answered. */
export async function report(
	fields: Record<string, unknown> = {}
): Promise<Told> {
	advance(1000);
	const response = await heartbeat({ playsWorkshop: true, ...fields });
	expect(response.status).toBe(202);
	return (await response.json()) as Told;
}

export async function desk(id = ID): Promise<PlayerMissionPlayAnswer> {
	const response = await request(playPath(id));
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toContain("no-store");
	return (await response.json()) as PlayerMissionPlayAnswer;
}

export const start = (id = ID) => send("POST", playPath(id), {});
export const stop = (id = ID) => send("DELETE", playPath(id));

export const fetchFile = (order: string, serverId = SERVER) =>
	request(
		`/api/renown/server-workshop-mission?serverId=${serverId}&order=${order}`,
		{ headers: { authorization: `Bearer ${syncToken}` } }
	);

/** Ada starts the mission, and the server hears of it. Answers the order. */
export async function toldServer(): Promise<string> {
	expect((await start()).response.status).toBe(200);
	const told = await report();
	const order = told.workshop?.order;
	if (!order) {
		throw new Error("The server got no order");
	}
	return order;
}

/** What a server on the mission reports. */
export const onMission = (
	order: string,
	fields: Record<string, unknown> = {}
): Record<string, unknown> => ({
	map: MAP,
	missionId: ON_SERVER,
	workshop: { order, state: "ready" },
	...fields,
});

/** The server fetched the file and TF2 plays it. Answers the order. */
export async function loadedServer(): Promise<string> {
	const order = await toldServer();
	expect((await fetchFile(order)).status).toBe(200);
	await report(onMission(order));
	return order;
}

/** Two idle servers, a shared mission, and Ada signed in. */
export function useWorkshopRuns(): void {
	useChatRoutes();
	beforeEach(async () => {
		forgetPlayerMissionRates();
		seedMission();
		seedSpare();
		await report();
		signIn(ada);
	});
}
