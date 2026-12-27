import { describe, expect, test } from "bun:test";
import type { PlaylistEntry, PlaylistState } from "@renown/game-data";

import {
	database,
	leader,
	mercs,
	partyUp,
	post,
	request,
	second,
	serverOn,
	signIn,
	status,
	third,
	usePartyRoutes,
} from "./party-routes-harness";
import type { FakeMongoDocument } from "./test-helpers/fake-mongo";

// Gauntlet with a party (#242): up to six mercs queue for it together and
// play the same run, and the queue seats them in a run that is going on when
// it has room for the whole party. Example data only: made-up mercs.

usePartyRoutes();

const GAUNTLET_SQUAD = 6;

async function gauntletEntry(): Promise<PlaylistEntry> {
	const response = await request("/api/renown/playlists");
	expect(response.status).toBe(200);
	const { playlists } = (await response.json()) as {
		playlists: PlaylistState[];
	};
	const entry = playlists.find((state) => state.playlist.id === "gauntlet")
		?.current.entries[0];
	if (!entry) {
		throw new Error("Gauntlet has no map this week");
	}
	return entry;
}

/** A Gauntlet server on this entry, empty unless told otherwise. */
function gauntletServer(
	entry: PlaylistEntry,
	fields: FakeMongoDocument = {}
): FakeMongoDocument {
	return serverOn(entry, {
		label: "Example Gauntlet",
		maxPlayers: GAUNTLET_SQUAD,
		mode: "expedition",
		playlistId: "gauntlet",
		serverId: "gauntlet-01",
		...fields,
	});
}

/** The server each queued merc holds a slot on, null while they wait. */
function seatedOn(): (string | null)[] {
	return database
		.documents("renown_queue_tickets")
		.map(
			(ticket) =>
				(ticket.match as { serverId: string } | null | undefined)?.serverId ??
				null
		);
}

function allOnGauntlet(count: number): string[] {
	return Array.from({ length: count }, () => "gauntlet-01");
}

async function queueGauntlet(entry: PlaylistEntry) {
	const saved = await post("/selection", {
		entryIds: [entry.id],
		pick: "chosen",
	});
	expect(saved.error ?? "").toBe("");
	const queued = await post("/queue");
	expect(queued.error ?? "").toBe("");
	return queued.data.queue;
}

describe("A party in Gauntlet", () => {
	test("three mercs queue together and land on one server", async () => {
		const entry = await gauntletEntry();
		database.seed("renown_server_heartbeats", [gauntletServer(entry)]);
		await partyUp(second, third);
		expect(await queueGauntlet(entry)).toMatchObject({
			match: { entryId: entry.id, serverId: "gauntlet-01" },
			stage: "ready",
		});
		expect(seatedOn()).toEqual(allOnGauntlet(3));
		for (const merc of [second, third]) {
			signIn(merc);
			expect((await status()).queue?.match?.serverId).toBe("gauntlet-01");
		}
	});

	test("a party of six fills the squad and takes no seventh merc", async () => {
		const entry = await gauntletEntry();
		database.seed("renown_server_heartbeats", [gauntletServer(entry)]);
		const code = await partyUp(...mercs.slice(1, GAUNTLET_SQUAD));
		await post("/selection", { entryIds: [entry.id], pick: "chosen" });

		signIn(mercs[GAUNTLET_SQUAD] as (typeof mercs)[number]);
		const full = await post("/join", { code });
		expect(full.response.status).toBe(409);
		expect(full.error).toContain("takes up to 6 mercs");

		signIn(leader);
		expect((await queueGauntlet(entry))?.stage).toBe("ready");
		expect(seatedOn()).toEqual(allOnGauntlet(GAUNTLET_SQUAD));
	});

	test("a party joins a run that is going on when it has room for all", async () => {
		const entry = await gauntletEntry();
		database.seed("renown_server_heartbeats", [
			gauntletServer(entry, { players: 3, runInProgress: true, wave: 4 }),
		]);
		await partyUp(second, third);
		expect(await queueGauntlet(entry)).toMatchObject({
			match: { inProgress: { wave: 4 }, serverId: "gauntlet-01" },
			stage: "ready",
		});
		expect(seatedOn()).toEqual(allOnGauntlet(3));
	});

	test("a party is never split over the last free seats", async () => {
		const entry = await gauntletEntry();
		database.seed("renown_server_heartbeats", [
			gauntletServer(entry, { players: 4, runInProgress: true, wave: 4 }),
		]);
		await partyUp(second, third);
		expect(await queueGauntlet(entry)).toMatchObject({
			match: null,
			stage: "searching",
		});
		expect(seatedOn()).toEqual([null, null, null]);

		// A merc on their own still gets one of them.
		signIn(leader);
		await post("/queue/leave");
		const alone = mercs[4] as (typeof mercs)[number];
		signIn(alone);
		await post("/create");
		expect((await queueGauntlet(entry))?.match?.serverId).toBe("gauntlet-01");
	});

	test("a party that wants a fresh run stays out of one that is going on", async () => {
		const entry = await gauntletEntry();
		database.seed("renown_server_heartbeats", [
			gauntletServer(entry, { players: 1, runInProgress: true, wave: 4 }),
		]);
		await partyUp(second);
		await post("/selection", {
			entryIds: [entry.id],
			joinInProgress: false,
			pick: "chosen",
		});
		expect((await post("/queue")).data.queue).toMatchObject({
			match: null,
			stage: "searching",
		});
	});
});
