import { describe, expect, test } from "bun:test";
import type { PlaylistEntry } from "@renown/game-data";

import {
	database,
	heartbeat,
	leader,
	missions,
	post,
	serverAsks,
	serverOn,
	signIn,
	usePartyRoutes,
} from "./party-routes-harness";

usePartyRoutes();

// Example data only: the servers below do not exist. Every server can run
// every type: the queue moves an empty one to the playlist a party waits for,
// and the walk-in rule keeps a server on each walk-in type (server-pool.ts).

const AOT_SERVER = {
	map: "ctf_2fort",
	mode: "aot",
	playlistId: null,
	serverType: "aot",
	slots: 64,
};

describe("one pool of server types", () => {
	test("an AOT server is moved to the playlist a party waits for", async () => {
		const [, wanted] = (await missions()) as [PlaylistEntry, PlaylistEntry];
		database.seed("renown_server_heartbeats", [heartbeat(AOT_SERVER)]);
		signIn(leader);
		await post("/selection", { entryIds: [wanted.id], pick: "chosen" });
		const queued = await post("/queue");
		expect(queued.data.queue?.stage).toBe("preparing");
		expect(database.documents("renown_server_orders")).toMatchObject([
			{ _id: "teufort-01", entryId: wanted.id, playlistId: "missions" },
		]);
		// It asks as "aot" and hears where to go.
		expect((await serverAsks(null, undefined, "aot")).switchPlaylist).toBe(
			"missions"
		);
		// Without the sync token nothing is said.
		expect((await serverAsks(null, null, "aot")).switchPlaylist).toBe(null);
	});

	test("an empty server with no order goes to a walk-in type with none", async () => {
		const [running] = (await missions()) as [PlaylistEntry];
		database.seed("renown_server_heartbeats", [
			serverOn(running, { slots: 64 }),
			heartbeat({ ...AOT_SERVER, serverId: "teufort-02" }),
		]);
		expect((await serverAsks(running)).switchPlaylist).toBe("expeditions");
		expect((await serverAsks(running, null)).switchPlaylist).toBe(null);
	});

	test("a server too small for the walk-in type stays", async () => {
		const [running] = (await missions()) as [PlaylistEntry];
		database.seed("renown_server_heartbeats", [
			serverOn(running, { slots: 32 }),
			heartbeat({ ...AOT_SERVER, serverId: "teufort-02" }),
		]);
		expect((await serverAsks(running)).switchPlaylist).toBe(null);
	});

	test("the only AOT server stays on AOT", async () => {
		database.seed("renown_server_heartbeats", [
			heartbeat(AOT_SERVER),
			heartbeat({
				mode: "expedition",
				playlistId: "expeditions",
				serverId: "teufort-02",
			}),
		]);
		expect((await serverAsks(null, undefined, "aot")).switchPlaylist).toBe(
			null
		);
	});
});
