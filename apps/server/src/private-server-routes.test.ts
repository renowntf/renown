import { describe, expect, test } from "bun:test";
import {
	type PrivateServerAnswer,
	parsePrivateServer,
} from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	ben,
	cal,
	database,
	heartbeat,
	noSteam,
	request,
	send,
	signIn,
	type TestMerc,
	useChatRoutes,
} from "./chat-routes-harness";
import { addRow } from "./test-helpers/staff-session";

// Private servers of the Renown Pass (private-server-store.ts). Example data
// only: every merc, server and address is made up.

useChatRoutes();

const ROUTE = "/api/renown/private-server";
const SERVER = "teufort-01";
const ADDRESS = "203.0.113.20:27015";
const DAY = 86_400_000;
const MINUTE = 60_000;

function givePass(merc: TestMerc, days = 30): void {
	const now = new Date();
	addRow("renown_pass", {
		_id: merc.steamId,
		endsAt: new Date(now.getTime() + days * DAY),
		log: [],
		name: merc.name,
		source: "staff",
		startedAt: now,
		updatedAt: now,
	});
}

/** A second server of the same playlist, so one may leave the pool. */
function seedSpare(fields: Record<string, unknown> = {}): void {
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
		serverId: "zz-spare",
		status: "live",
		syncedAt: new Date(),
		...fields,
	});
}

/** A report of the server a moment later, and what it is answered. */
async function report(
	fields: Record<string, unknown> = {}
): Promise<{ allow?: string[]; private?: boolean }> {
	advance(1000);
	const response = await heartbeat(fields);
	expect(response.status).toBe(202);
	return (await response.json()) as never;
}

async function desk(): Promise<PrivateServerAnswer> {
	const response = await request(ROUTE);
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toContain("no-store");
	const answer = parsePrivateServer(await response.json());
	if (!answer) {
		throw new Error("The private server answer has the wrong shape");
	}
	return answer;
}

const act = (path: string, body: unknown = {}) =>
	send("POST", `${ROUTE}${path}`, body);
const claims = () => database.documents("renown_private_servers");

/** Two idle servers, and Ada signed in with a Pass. */
async function idlePool(): Promise<void> {
	seedSpare();
	await report();
	givePass(ada);
	signIn(ada);
}

/** Ada's server, open and shut to everyone else. */
async function openedServer(): Promise<void> {
	await idlePool();
	expect((await act("/open")).response.status).toBe(200);
	expect((await report()).private).toBe(true);
}

/** The server is in the public pool again. */
async function expectPublic(): Promise<void> {
	expect(claims()).toHaveLength(0);
	expect(await report()).toMatchObject({ allow: [], private: false });
	const row = database
		.documents("renown_server_heartbeats")
		.find((entry) => entry.serverId === SERVER);
	expect(row?.private).toBe(false);
}

describe("Private servers: who may open one", () => {
	test("a guest gets 401, a merc without a Pass 403 and nothing to show", async () => {
		seedSpare();
		await report();
		expect((await act("/open")).response.status).toBe(401);
		signIn(noSteam);
		expect((await act("/open")).response.status).toBe(409);
		signIn(ada);
		const refused = await act("/open");
		expect(refused.response.status).toBe(403);
		expect(refused.data.error).toBe("You have no Renown Pass.");
		expect((await act("/list", { add: [ben.steamId] })).response.status).toBe(
			403
		);
		expect(await desk()).toEqual({ invited: [], pass: null, server: null });
		expect(claims()).toHaveLength(0);
	});

	test("a Pass that ran out opens nothing", async () => {
		await idlePool();
		advance(31 * DAY);
		expect((await act("/open")).response.status).toBe(403);
	});

	test("another site cannot open one for the merc", async () => {
		await idlePool();
		const { response } = await send(
			"POST",
			`${ROUTE}/open`,
			{},
			{
				origin: "https://evil.example",
			}
		);
		expect(response.status).toBe(403);
		expect(claims()).toHaveLength(0);
	});
});

describe("Private servers: which server is taken", () => {
	test("an idle one, once; the address shows when the server is shut", async () => {
		await idlePool();
		const opened = parsePrivateServer((await act("/open")).data);
		expect(opened?.server).toMatchObject({
			closing: false,
			connectAddress: null,
			label: "Example Missions 01",
			ready: false,
		});
		// Asking again keeps the same one.
		expect((await act("/open")).response.status).toBe(200);
		expect(claims()).toHaveLength(1);
		expect(claims()[0]).toMatchObject({ _id: ada.steamId, serverId: SERVER });

		expect(await report()).toMatchObject({
			allow: [ada.steamId],
			private: true,
		});
		expect((await desk()).server).toMatchObject({
			connectAddress: ADDRESS,
			ready: true,
		});
		// The live list leaves it out.
		const live = await (await request("/api/renown/activity")).text();
		expect(live).not.toContain(ADDRESS);
	});

	test("an empty one, which a game server reports as quiet", async () => {
		// The plugin sets a run up before anyone joins (server-pool.ts).
		seedSpare({ runInProgress: true, status: "quiet" });
		seedSpare({ serverId: "zz-spare-2", status: "quiet" });
		givePass(ada);
		signIn(ada);
		expect((await act("/open")).response.status).toBe(200);
		expect(claims()).toHaveLength(1);
	});

	test("never the last public one", async () => {
		await report();
		givePass(ada);
		signIn(ada);
		const refused = await act("/open");
		expect(refused.response.status).toBe(409);
		expect(refused.data.error).toBe(
			"No server is free right now. Try again in a few minutes."
		);
		expect(claims()).toHaveLength(0);
	});

	test("two holders never share one, and the second leaves one public", async () => {
		await idlePool();
		givePass(ben);
		expect((await act("/open")).response.status).toBe(200);
		signIn(ben);
		expect((await act("/open")).response.status).toBe(409);
		expect(claims()).toHaveLength(1);
	});

	const TAKEN: [string, Record<string, unknown>][] = [
		["with a merc on", { players: 1 }],
		["held by an admin", { adminHeld: true }],
		["still starting", { status: "starting" }],
		[
			"with a slot held for a merc who dropped out",
			{
				crewHeld: [cal.steamId],
				crewHeldUntil: new Date("2100-01-01T00:00:00.000Z"),
			},
		],
		["that stopped reporting", { syncedAt: new Date(0) }],
		["that was put to sleep since its last report", { asleepAt: new Date() }],
		["an admin made private", { private: true }],
	];
	for (const [what, fields] of TAKEN) {
		test(`not one ${what}`, async () => {
			seedSpare(fields);
			seedSpare({ ...fields, serverId: "zz-spare-2" });
			givePass(ada);
			signIn(ada);
			expect((await act("/open")).response.status).toBe(409);
			expect(claims()).toHaveLength(0);
		});
	}

	test("not one the queue promised to a party", async () => {
		await idlePool();
		const expiresAt = new Date(Date.now() + MINUTE);
		addRow("renown_queue_tickets", {
			_id: "ticket-1",
			match: { expiresAt, serverId: SERVER },
		});
		addRow("renown_server_orders", { _id: "zz-spare", expiresAt });
		expect((await act("/open")).response.status).toBe(409);
	});

	test("a merc who walked in first keeps the server public", async () => {
		await idlePool();
		await act("/open");
		expect(await report({ players: 1 })).toMatchObject({ private: false });
		expect((await desk()).server).toBeNull();
		await expectPublic();
	});
});

describe("Private servers: what the public sees", () => {
	const LABEL = "Example Missions 01";
	const SECRETS = [SERVER, LABEL, ADDRESS, ada.name, ada.steamId.slice(-6)];
	const PUBLIC_READS = [
		"/api/renown/activity",
		"/api/renown/bootstrap",
		"/api/renown/live-counts",
		"/api/renown/portal",
		"/api/renown/runs",
		"/api/renown/watch",
	];

	/** What a guest is answered. */
	async function guestReads(path: string): Promise<string> {
		signIn(null);
		const response = await request(path);
		expect(response.status).toBe(200);
		return await response.text();
	}

	/** Ada reports from the server, and finished a match on it. */
	function seedPlay(isPrivate: boolean): void {
		addRow("renown_server_progress", {
			map: "mvm_decoy",
			mode: "rift",
			serverId: SERVER,
			steamId: ada.steamId,
			syncedAt: new Date(),
		});
		addRow("renown_run_sessions", {
			displayName: ada.name,
			map: "mvm_decoy",
			missionId: "mvm-decoy-mission-1",
			mode: "rift",
			...(isPrivate ? { private: true } : {}),
			runId: "example-run-1",
			serverId: SERVER,
			steamId: ada.steamId,
			syncedAt: new Date(),
		});
	}

	for (const path of PUBLIC_READS) {
		test(`${path} names neither the server nor who is on it`, async () => {
			await openedServer();
			await report({ players: 1 });
			seedPlay(true);
			// Also a match from before the server was taken.
			seedPlay(false);
			const text = await guestReads(path);
			for (const secret of SECRETS) {
				expect(text).not.toContain(secret);
			}
		});
	}

	test("the list still has the public server, and both once it is closed", async () => {
		await openedServer();
		seedPlay(false);
		expect(await guestReads("/api/renown/activity")).toContain("zz-spare");
		signIn(ada);
		expect((await act("/close")).response.status).toBe(200);
		const open = await guestReads("/api/renown/activity");
		expect(open).toContain("zz-spare");
		expect(open).toContain(SERVER);
	});

	test("the live counts drop it when it is taken, and list it again after", async () => {
		await idlePool();
		expect(await guestReads("/api/renown/live-counts")).toContain(LABEL);
		signIn(ada);
		expect((await act("/open")).response.status).toBe(200);
		// Its next heartbeat has not come yet.
		expect(await guestReads("/api/renown/live-counts")).not.toContain(LABEL);
		signIn(ada);
		expect((await act("/close")).response.status).toBe(200);
		expect(await guestReads("/api/renown/live-counts")).toContain(LABEL);
	});
});

describe("Private servers: who may join", () => {
	test("the host adds and removes mercs, and they see the server", async () => {
		await openedServer();
		database.seed("user", [
			{ _id: ada.id, name: ada.name },
			{ _id: ben.id, name: ben.name },
		]);
		const stranger = "76561198000009777";
		const added = await act("/list", { add: [ben.steamId, stranger] });
		expect(added.response.status).toBe(200);
		// Sent twice, it changes nothing.
		await act("/list", { add: [ben.steamId, stranger] });
		const { server } = await desk();
		expect(server?.allow.map(({ name, steamId }) => [name, steamId])).toEqual([
			[ada.name, ada.steamId],
			[ben.name, ben.steamId],
			[null, stranger],
		]);
		expect((await report()).allow).toEqual([
			ada.steamId,
			ben.steamId,
			stranger,
		]);

		signIn(ben);
		expect(await desk()).toMatchObject({
			invited: [
				{
					connectAddress: ADDRESS,
					host: { name: ada.name, steamId: ada.steamId },
					ready: true,
				},
			],
			pass: null,
			server: null,
		});
		signIn(cal);
		expect((await desk()).invited).toEqual([]);

		signIn(ada);
		await act("/list", { remove: [ben.steamId, ada.steamId] });
		expect((await report()).allow).toEqual([ada.steamId, stranger]);
		signIn(ben);
		expect((await desk()).invited).toEqual([]);
	});

	test("a list over 64 mercs or with a wrong ID is refused whole", async () => {
		await openedServer();
		const many = Array.from(
			{ length: 64 },
			(_, index) => `765611980001${String(index).padStart(5, "0")}`
		);
		const full = await act("/list", { add: many });
		expect(full.response.status).toBe(409);
		expect(full.data.error).toBe("A private server lists 64 mercs at most.");
		expect((await act("/list", { add: ["ben"] })).response.status).toBe(400);
		expect((await desk()).server?.allow).toHaveLength(1);
	});

	test("without a server there is no list", async () => {
		await idlePool();
		expect((await act("/list", { add: [ben.steamId] })).response.status).toBe(
			409
		);
	});
});

const RUN = { players: 2, runInProgress: true, wave: 3, waves: 7 };

describe("Private servers: how one goes back", () => {
	test("closed while empty, it is public at once", async () => {
		await openedServer();
		const closed = await act("/close");
		expect(closed.response.status).toBe(200);
		expect(parsePrivateServer(closed.data)?.server).toBeNull();
		// Sent twice, it changes nothing.
		expect((await act("/close")).response.status).toBe(200);
		await expectPublic();
	});

	test("closed during a run, it stays private until the run is over", async () => {
		await openedServer();
		await report(RUN);
		const closed = parsePrivateServer((await act("/close")).data);
		expect(closed?.server?.closing).toBe(true);
		expect((await act("/list", { add: [ben.steamId] })).data.error).toBe(
			"This server is closing, so its list stays as it is."
		);
		const again = await act("/open");
		expect(again.response.status).toBe(409);
		expect(again.data.error).toContain("still finishing its run");
		expect((await report(RUN)).private).toBe(true);
		// The run ended with the mercs still on.
		expect((await report({ players: 2 })).private).toBe(false);
		await expectPublic();
	});

	test("when the Pass ends, the run in progress is played out", async () => {
		await openedServer();
		database.seed("renown_pass", []);
		expect((await report(RUN)).private).toBe(true);
		signIn(ada);
		expect((await desk()).server?.closing).toBe(true);
		// A new mission is a new run.
		const next = await report({ ...RUN, missionId: "mvm-decoy-mission-2" });
		expect(next.private).toBe(false);
		await expectPublic();
	});

	test("left empty for 15 minutes, it goes back; in use, it stays", async () => {
		await openedServer();
		for (let minutes = 0; minutes < 20; minutes += 2) {
			advance(2 * MINUTE);
			expect((await report({ players: 1 })).private).toBe(true);
		}
		advance(14 * MINUTE);
		expect((await report()).private).toBe(true);
		advance(2 * MINUTE);
		expect((await report()).private).toBe(false);
		await expectPublic();
	});

	test("a server that stopped reporting is let go", async () => {
		await openedServer();
		advance(4 * MINUTE);
		expect((await desk()).server).toBeNull();
		await expectPublic();
	});

	test("an owner whose claim is gone does not keep it private", async () => {
		await openedServer();
		database.seed("renown_private_servers", []);
		expect((await report()).private).toBe(false);
		await expectPublic();
	});
});

describe("Private servers: an admin's own setting", () => {
	test("ends the claim, and no rule undoes it", async () => {
		await openedServer();
		signIn(admin, "admin");
		const set = await send(
			"POST",
			`/api/renown/admin/servers/${SERVER}/access`,
			{ allow: [cal.steamId], private: true }
		);
		expect(set.response.status).toBe(200);
		expect(claims()).toHaveLength(0);
		advance(20 * MINUTE);
		expect(await report()).toMatchObject({
			allow: [cal.steamId],
			private: true,
		});
		signIn(ada);
		expect((await desk()).server).toBeNull();
	});
});
