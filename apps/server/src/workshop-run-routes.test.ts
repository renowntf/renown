import { describe, expect, test } from "bun:test";

import {
	ada,
	advance,
	ben,
	cal,
	database,
	noSteam,
	request,
	send,
	signIn,
} from "./chat-routes-harness";
import { addRow } from "./test-helpers/staff-session";
import {
	ADDRESS,
	changeMission,
	desk,
	fetchFile,
	ID,
	loadedServer,
	MAP,
	MINUTE,
	OTHER_ID,
	onMission,
	playPath,
	report,
	runOn,
	runs,
	SERVER,
	SPARE,
	seedLive,
	seedMission,
	seedParty,
	seedSpare,
	start,
	stop,
	TITLE,
	toldServer,
	useWorkshopRuns,
} from "./workshop-run-routes-harness";

// Starting a shared workshop mission on a Renown server (#360): who may, and
// which server is taken. How a run goes on is in workshop-run-life.test.ts.

useWorkshopRuns();

describe("Workshop missions: who may start one", () => {
	test("a guest gets 401, an account without Steam 409", async () => {
		signIn(null);
		expect((await request(playPath())).status).toBe(401);
		expect((await start()).response.status).toBe(401);
		signIn(noSteam);
		const refused = await start();
		expect(refused.response.status).toBe(409);
		expect(refused.data.code).toBe("STEAM_REQUIRED");
		expect(runs()).toHaveLength(0);
	});

	test("another site cannot start one for the merc", async () => {
		const { response } = await send(
			"POST",
			playPath(),
			{},
			{
				origin: "https://evil.example",
			}
		);
		expect(response.status).toBe(403);
		expect(runs()).toHaveLength(0);
	});

	test("nothing but the mission's id is taken from the page", async () => {
		const { response } = await send("POST", playPath(), { map: "mvm_decoy" });
		expect(response.status).toBe(400);
		expect((await start("NOT-AN-ID")).response.status).toBe(404);
		expect(runs()).toHaveLength(0);
	});

	test("a draft, a mission taken back and one staff took down are refused", async () => {
		expect((await start(OTHER_ID)).response.status).toBe(404);
		changeMission({
			takenDown: {
				at: new Date(),
				by: { id: "example-mod", name: "Example Mod" },
				reason: "Example",
			},
		});
		expect((await start()).response.status).toBe(404);
		changeMission({ shared: null, takenDown: null });
		expect((await start()).response.status).toBe(404);
		expect(runs()).toHaveLength(0);
	});

	test("only the party's leader starts it, for the whole party", async () => {
		seedParty([ben, ada]);
		const why = "Only your party's leader can start it.";
		expect(await desk()).toMatchObject({ blocked: why, party: 2, run: null });
		const refused = await start();
		expect(refused.response.status).toBe(409);
		expect(refused.data.error).toBe(why);
		expect(runs()).toHaveLength(0);

		signIn(ben);
		expect((await start()).response.status).toBe(200);
		expect(runOn()?.mercs).toEqual([ben.steamId, ada.steamId]);
		signIn(ada);
		expect((await desk()).run).toMatchObject({
			canStop: false,
			connectAddress: null,
			state: "starting",
		});
		// A merc outside the party learns nothing of it.
		signIn(cal);
		expect((await desk()).run).toBeNull();
	});

	test("a party in the queue leaves it first", async () => {
		seedParty([ada, ben]);
		addRow("renown_queue_tickets", {
			_id: ben.steamId,
			expiresAt: new Date(Date.now() + MINUTE),
		});
		const refused = await start();
		expect(refused.response.status).toBe(409);
		expect(refused.data.error).toContain("in the queue");
		expect(runs()).toHaveLength(0);
	});

	test("starts in a row are slowed down", async () => {
		for (let count = 0; count < 6; count += 1) {
			expect((await start()).response.status).toBe(200);
		}
		const slowed = await start();
		expect(slowed.response.status).toBe(429);
		expect(slowed.response.headers.get("retry-after")).not.toBeNull();
	});
});

describe("Workshop missions: which server is taken", () => {
	test("an empty one whose plugin plays them, once", async () => {
		expect(await desk()).toEqual({
			blocked: null,
			free: true,
			party: 1,
			run: null,
		});
		const started = await start();
		expect(started.response.status).toBe(200);
		expect(started.data.run).toMatchObject({
			canStop: true,
			connectAddress: null,
			ended: null,
			missionId: ID,
			server: "Example Missions 01",
			state: "starting",
		});
		const order = runOn()?.order;
		// Sent again, it is the same run.
		expect((await start()).response.status).toBe(200);
		expect(runs()).toHaveLength(1);
		expect(runOn()?.order).toBe(order);
		// The live list leaves the server out.
		const live = await (await request("/api/renown/activity")).text();
		expect(live).not.toContain(ADDRESS);
	});

	test("a second mission waits for the first", async () => {
		seedMission(OTHER_ID);
		await start();
		const refused = await start(OTHER_ID);
		expect(refused.response.status).toBe(409);
		expect(refused.data.error).toContain("a mission on a server already");
		// Its page shows the run the party has.
		expect((await desk(OTHER_ID)).run?.missionId).toBe(ID);
		expect(runs()).toHaveLength(1);
	});

	const TAKEN: [string, Record<string, unknown>][] = [
		["with an older plugin", { playsWorkshop: undefined }],
		["whose build cannot play them now", { playsWorkshop: false }],
		["with a stranger on", { players: 1 }],
		["held by an admin", { adminHeld: true }],
		["with a run in progress", { players: 2, runInProgress: true, wave: 3 }],
	];
	for (const [what, fields] of TAKEN) {
		test(`not one ${what}`, async () => {
			await report(fields);
			expect((await desk()).free).toBe(false);
			const refused = await start();
			expect(refused.response.status).toBe(409);
			expect(refused.data.error).toBe(
				"No server is free right now. Try again in a few minutes."
			);
			expect(runs()).toHaveLength(0);
		});
	}

	test("not one that was put to sleep, until it reports again", async () => {
		database.seed(
			"renown_server_heartbeats",
			database
				.documents("renown_server_heartbeats")
				.map((row) =>
					row.serverId === SERVER ? { ...row, asleepAt: new Date() } : row
				)
		);
		expect((await desk()).free).toBe(false);
		expect((await start()).response.status).toBe(409);
		expect(runs()).toHaveLength(0);
		// It woke up: its first report counts from the start again.
		await report();
		expect((await start()).response.status).toBe(200);
	});

	test("never the last public one", async () => {
		database.seed(
			"renown_server_heartbeats",
			database
				.documents("renown_server_heartbeats")
				.filter((row) => row.serverId !== SPARE)
		);
		expect((await start()).response.status).toBe(409);
		expect(runs()).toHaveLength(0);
	});

	test("not one the queue or a Pass holder has", async () => {
		seedSpare({ serverId: "zz-spare-2" });
		addRow("renown_queue_tickets", {
			_id: "ticket-1",
			expiresAt: new Date(Date.now() + MINUTE),
			match: { expiresAt: new Date(Date.now() + MINUTE), serverId: SERVER },
		});
		expect((await start()).response.status).toBe(409);
		database.seed("renown_queue_tickets", []);
		addRow("renown_private_servers", { _id: cal.steamId, serverId: SERVER });
		expect((await start()).response.status).toBe(409);
		expect(runs()).toHaveLength(0);
	});

	test("the party's own server, while it is theirs alone and before wave 1", async () => {
		seedParty([ada, ben]);
		await report({ players: 2 });
		seedLive([ada, cal]);
		expect((await start()).response.status).toBe(409);
		seedLive([ada, ben], { phase: "wave" });
		expect((await start()).response.status).toBe(409);
		seedLive([ada, ben], { wave: 3 });
		expect((await start()).response.status).toBe(409);
		// The live report misses somebody the heartbeat counts.
		seedLive([ada]);
		expect((await start()).response.status).toBe(409);
		seedLive([ada, ben]);
		expect((await start()).response.status).toBe(200);
		expect(runOn()?.here).toBe(2);
		expect((await report({ players: 2 })).workshop?.id).toBe(ID);
	});

	test("the rest of the party may walk in on their own server", async () => {
		seedParty([ada, ben]);
		await report({ players: 1 });
		seedLive([ada]);
		expect((await start()).response.status).toBe(200);
		expect(runOn()?.here).toBe(1);
		expect((await report({ players: 2 })).workshop?.id).toBe(ID);
		expect((await desk()).run?.ended).toBeNull();
	});

	test("more mercs than the party has keep the server", async () => {
		seedParty([ada, ben]);
		await report({ players: 1 });
		seedLive([ada]);
		expect((await start()).response.status).toBe(200);
		expect((await report({ players: 3 })).workshop).toBeNull();
		expect((await desk()).run).toMatchObject({
			ended: "Somebody else got to the server first. Start it again.",
			state: "ended",
		});
	});

	test("a merc who walked in first keeps the server", async () => {
		await start();
		const told = await report({ players: 1 });
		expect(told).toMatchObject({ private: false, workshop: null });
		expect((await desk()).run).toMatchObject({
			ended: "Somebody else got to the server first. Start it again.",
			state: "ended",
		});
	});
});

describe("Workshop missions: the file a server gets", () => {
	test("has the mission and nothing its maker typed", async () => {
		const order = await toldServer();
		const file = await fetchFile(order);
		expect(file.status).toBe(200);
		expect(file.headers.get("content-type")).toContain("text/plain");
		expect(file.headers.get("cache-control")).toBe("no-store");
		const text = await file.text();
		expect(text.split("\n")[0]).toMatch(
			new RegExp(`^// renown-workshop v1 ${ID} ${MAP} \\d+$`)
		);
		expect(text).not.toContain(TITLE);
		expect(text).not.toContain("Example");
	});

	test("goes only to the server that has the order", async () => {
		const order = await toldServer();
		expect((await fetchFile(order, "expeditions-01")).status).not.toBe(200);
		expect((await fetchFile("zzzzzzzzzzzz")).status).toBe(410);
		const open = await request(
			`/api/renown/server-workshop-mission?serverId=${SERVER}&order=${order}`
		);
		expect(open.status).toBe(503);
	});

	test("is refused for good once staff took the mission down", async () => {
		const order = await toldServer();
		changeMission({
			takenDown: {
				at: new Date(),
				by: { id: "example-mod", name: "Example Mod" },
				reason: "Example",
			},
		});
		expect((await fetchFile(order)).status).toBe(410);
		expect((await desk()).run).toMatchObject({
			ended: "The mission is not shared any more.",
			state: "ended",
		});
		expect(await report()).toMatchObject({ private: false, workshop: null });
	});

	test("is refused once the order is stopped", async () => {
		const order = await toldServer();
		await stop();
		expect((await fetchFile(order)).status).toBe(410);
	});
});

describe("Workshop missions: joining", () => {
	test("the address shows once the server plays it, to the party only", async () => {
		seedParty([ada, ben]);
		const order = await toldServer();
		expect((await desk()).run?.connectAddress).toBeNull();
		await fetchFile(order);
		await report({ workshop: { order, state: "loading" } });
		expect((await desk()).run).toMatchObject({
			connectAddress: null,
			state: "starting",
		});
		const told = await report(onMission(order));
		expect(told).toMatchObject({
			allow: [ada.steamId, ben.steamId],
			private: true,
			workshop: { id: ID, map: MAP, order },
		});
		signIn(ben);
		expect((await desk()).run).toMatchObject({
			canStop: false,
			connectAddress: ADDRESS,
			state: "ready",
		});
		signIn(cal);
		expect(JSON.stringify(await desk())).not.toContain(ADDRESS);
	});

	test("a refresh later it is still the same run", async () => {
		await loadedServer();
		advance(MINUTE);
		await report(onMission(String(runOn()?.order), { players: 1 }));
		expect((await desk()).run).toMatchObject({
			connectAddress: ADDRESS,
			state: "ready",
		});
	});
});
