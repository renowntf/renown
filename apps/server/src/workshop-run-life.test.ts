import { describe, expect, test } from "bun:test";

import {
	ada,
	admin,
	advance,
	ben,
	cal,
	database,
	postJson,
	send,
	signIn,
	syncToken,
} from "./chat-routes-harness";
import { makePayload } from "./renown-routes-harness";
import {
	desk,
	fetchFile,
	ID,
	loadedServer,
	MINUTE,
	ON_SERVER,
	onMission,
	report,
	runOn,
	runs,
	SERVER,
	seedParty,
	start,
	stop,
	toldServer,
	useWorkshopRuns,
} from "./workshop-run-routes-harness";

// A workshop mission's run on a Renown server from the order to the end
// (#360), and that nothing in it counts. Who may start one is in
// workshop-run-routes.test.ts.

useWorkshopRuns();

/** The server is in the public pool again. */
async function expectPublic(): Promise<void> {
	expect(runOn()?.open).toBe(false);
	expect(await report()).toMatchObject({
		allow: [],
		private: false,
		workshop: null,
	});
}

describe("Workshop missions: how a run ends", () => {
	test("stopped before the server heard of it, it is over at once", async () => {
		await start();
		const stopped = await stop();
		expect(stopped.response.status).toBe(200);
		expect(stopped.data.run).toMatchObject({ state: "ended" });
		await expectPublic();
		// Stopped again, nothing changes, and a new one starts.
		expect((await stop()).response.status).toBe(200);
		expect((await start()).response.status).toBe(200);
		expect(runs()).toHaveLength(1);
		expect(runOn()?.open).toBe(true);
	});

	test("only its leader stops it", async () => {
		seedParty([ada, ben]);
		await loadedServer();
		signIn(ben);
		expect((await stop()).response.status).toBe(403);
		expect(runOn()?.ended).toBeNull();
	});

	test("stopped while it is played, the server stays theirs until it left", async () => {
		const order = await loadedServer();
		await report(onMission(order, { players: 1 }));
		await stop();
		expect(await report(onMission(order, { players: 1 }))).toMatchObject({
			allow: [ada.steamId],
			private: true,
			workshop: null,
		});
		expect((await desk()).run).toMatchObject({
			connectAddress: null,
			ended: "Your party's leader stopped it.",
			state: "ended",
		});
		const early = await start();
		expect(early.response.status).toBe(409);
		expect(early.data.error).toContain("still leaving");
		// It is on a mission of its own again.
		expect(await report()).toMatchObject({ private: false, workshop: null });
		await expectPublic();
	});

	test("won, the page says so in the server's words", async () => {
		const order = await loadedServer();
		await report({ workshop: { order, reason: "won", state: "over" } });
		expect((await desk()).run?.ended).toBe("The run is over: won.");
		await expectPublic();
		advance(11 * MINUTE);
		await report();
		expect((await desk()).run).toBeNull();
	});

	test("failed, the page says why", async () => {
		const order = await toldServer();
		await report({
			workshop: { order, reason: "no such map", state: "failed" },
		});
		expect((await desk()).run?.ended).toBe(
			"The server could not start the mission: no such map."
		);
		await expectPublic();
	});

	test("a server that never loads it is given up", async () => {
		await toldServer();
		advance(5 * MINUTE);
		await report();
		expect((await desk()).run?.ended).toContain("took too long");
		await expectPublic();
	});

	test("left alone, the server goes back", async () => {
		const order = await loadedServer();
		for (let minutes = 0; minutes < 20; minutes += 2) {
			advance(2 * MINUTE);
			const told = await report(onMission(order, { players: 1 }));
			expect(told.workshop?.order).toBe(order);
		}
		advance(4 * MINUTE);
		await report(onMission(order));
		expect((await desk()).run?.ended).toContain("Nobody was on the server");
	});

	test("a server that restarted has lost the run", async () => {
		await loadedServer();
		// Its first report after the start does not know this API yet.
		expect((await report({ playsWorkshop: undefined })).workshop?.id).toBe(ID);
		expect((await report()).workshop).toBeNull();
		expect((await desk()).run?.ended).toContain("restarted");
	});

	test("a server that stopped reporting is let go", async () => {
		await loadedServer();
		advance(5 * MINUTE);
		expect((await desk()).run?.ended).toBe("The server went away.");
		expect(runOn()?.open).toBe(false);
	});

	test("silent with mercs on, the run goes on for 10 minutes", async () => {
		const order = await loadedServer();
		await report(onMission(order, { players: 1 }));
		// The API was away, and the page asks before the server reports.
		advance(9 * MINUTE);
		expect((await desk()).run?.ended).toBeNull();
		expect(await report(onMission(order, { players: 1 }))).toMatchObject({
			private: true,
			workshop: { order },
		});
		advance(11 * MINUTE);
		expect((await desk()).run?.ended).toBe("The server went away.");
		expect(runOn()?.open).toBe(false);
	});

	test("silent with mercs on, its leader can still stop it", async () => {
		const order = await loadedServer();
		await report(onMission(order, { players: 1 }));
		advance(4 * MINUTE);
		await stop();
		expect((await desk()).run?.ended).toBe("Your party's leader stopped it.");
		expect(runOn()?.open).toBe(false);
	});

	test("an admin's own setting wins", async () => {
		await loadedServer();
		signIn(admin, "admin");
		const set = await send(
			"POST",
			`/api/renown/admin/servers/${SERVER}/access`,
			{ allow: [cal.steamId], private: true }
		);
		expect(set.response.status).toBe(200);
		expect(await report()).toMatchObject({
			allow: [cal.steamId],
			private: true,
			workshop: null,
		});
		signIn(ada);
		expect((await desk()).run?.ended).toContain("Staff took");
	});
});

describe("Workshop missions: they pay nothing", () => {
	const headers = { authorization: `Bearer ${syncToken}` };
	const sync = (missionId?: string) => {
		const payload = makePayload({ steamId: ada.steamId });
		return postJson(
			"/api/renown/server-sync",
			missionId && payload.run
				? { ...payload, run: { ...payload.run, missionId } }
				: payload,
			headers
		);
	};
	const leaver = () =>
		postJson(
			"/api/renown/server-leaver",
			{
				reason: "left",
				runId: "example-run-1",
				serverId: SERVER,
				steamId: ada.steamId,
			},
			headers
		);

	test("what was earned before the server took it still counts", async () => {
		await toldServer();
		expect((await sync()).status).toBeLessThan(300);
	});

	test("from the file on, no report of the server is taken", async () => {
		const order = await toldServer();
		await fetchFile(order);
		const refused = await sync();
		expect(refused.status).toBe(409);
		expect(await refused.json()).toEqual({
			error: "A workshop mission counts for nothing",
		});
		expect((await leaver()).status).toBe(409);
		expect(database.documents("renown_leaderboard_entries")).toHaveLength(0);
		expect(database.documents("renown_server_progress")).toHaveLength(0);
	});

	test("nor while it still names the mission after the run", async () => {
		const order = await loadedServer();
		await stop();
		await report(onMission(order, { players: 1 }));
		expect((await sync()).status).toBe(409);
		// Even as an admin made the server public by hand.
		database.seed("renown_workshop_runs", []);
		expect((await leaver()).status).toBe(409);
		await report();
		expect((await sync()).status).toBeLessThan(300);
	});

	test("nor one that names such a mission itself", async () => {
		expect((await sync(ON_SERVER)).status).toBe(409);
	});
});

describe("Workshop missions: older builds", () => {
	test("a report this API cannot read does not refuse the heartbeat", async () => {
		const told = await report({ workshop: { order: "?", state: "new" } });
		expect(told.workshop).toBeNull();
	});

	test("a server without the field is answered as before", async () => {
		expect(await report({ playsWorkshop: undefined })).toMatchObject({
			allow: [],
			private: false,
			workshop: null,
		});
	});
});
