import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";

import {
	activityResponseSchema,
	database,
	downCollections,
	invalidatePortalBootstrap,
	postJson,
	request,
	setSession,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";

useRenownRoutes();

describe("Enlisting before play opens", () => {
	const steamId = "76561198000000042";
	const recruit = { user: { id: "recruit-1", name: "Example Recruit" } };
	const emailOnly = { user: { id: "recruit-2", name: "=Example Email" } };
	const admin = {
		user: { id: "admin-1", name: "Example Admin", role: "admin" as const },
	};

	type EnlistAnswer = {
		me: {
			email: string | null;
			enlistedAt: string;
			number: number;
			region: string | null;
			steam: boolean;
		} | null;
		open: boolean;
		recruits: number;
	};

	/** Runs a test the way production starts: with play closed. */
	async function closed(run: () => Promise<void>): Promise<void> {
		testEnv.RENOWN_PLAY = "closed";
		invalidatePortalBootstrap();
		try {
			await run();
		} finally {
			testEnv.RENOWN_PLAY = "open";
			invalidatePortalBootstrap();
		}
	}

	async function enlistment(body?: unknown): Promise<{
		data: EnlistAnswer;
		response: Response;
	}> {
		const response = await (body === undefined
			? request("/api/renown/enlistment")
			: postJson("/api/renown/enlistment", body));
		return { data: (await response.json()) as EnlistAnswer, response };
	}

	async function activityAddresses(): Promise<(string | null)[]> {
		const response = await request("/api/renown/activity");
		const data = activityResponseSchema.parse(await response.json());
		return data.servers.map((server) => server.connectAddress);
	}

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		setSession(null);
		setSystemTime();
		invalidatePortalBootstrap();
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: recruit.user.id },
			{
				accountId: "76561198000000043",
				providerId: "steam",
				userId: admin.user.id,
			},
		]);
		database.seed("renown_server_heartbeats", [
			{
				connectAddress: "203.0.113.5:27015",
				label: "Example Missions",
				map: "mvm_mannworks",
				maxPlayers: 6,
				missionId: "",
				mode: "rift",
				players: 2,
				playlistId: "missions",
				sequence: 1,
				serverId: "teufort-01",
				status: "live",
				syncedAt: new Date(),
			},
		]);
	});

	test("an open Renown names its servers and tells the site to let people play", async () => {
		expect(await activityAddresses()).toEqual(["203.0.113.5:27015"]);
		expect((await enlistment()).data).toEqual({
			me: null,
			open: true,
			recruits: 0,
		});
	});

	test("a closed Renown shows its servers without an address to join by", async () => {
		await closed(async () => {
			const activity = await request("/api/renown/activity");
			expect(activity.headers.get("cache-control")).toContain("no-store");
			expect(await activityAddresses()).toEqual([null]);
			const bootstrap = (await (
				await request("/api/renown/bootstrap")
			).json()) as {
				snapshot: { activity: { connectAddress: string | null; id: string }[] };
			};
			expect(bootstrap.snapshot.activity).toHaveLength(1);
			expect(bootstrap.snapshot.activity[0]?.connectAddress).toBeNull();
			expect((await enlistment()).data.open).toBe(false);

			// A signed-in account is no different: it is on the list, not in.
			setSession(recruit);
			expect(await activityAddresses()).toEqual([null]);
			expect((await enlistment()).data.open).toBe(false);
		});
	});

	test("a closed Renown refuses the queue and still shows the lobby", async () => {
		await closed(async () => {
			setSession(recruit);
			for (const path of ["/api/renown/queue", "/api/renown/queue/leave"]) {
				const refused = await postJson(path, { playlistId: "missions" });
				expect(refused.status).toBe(403);
				expect(await refused.json()).toEqual({
					code: "SERVERS_CLOSED",
					error: "Servers are closed right now",
				});
			}
			expect((await request("/api/renown/queue")).status).toBe(403);
			expect(database.documents("renown_queue_tickets")).toHaveLength(0);
			expect((await request("/api/renown/lobby")).status).toBe(200);
		});
	});

	test("an admin plays a closed Renown, to test the way in", async () => {
		await closed(async () => {
			setSession(admin);
			expect(await activityAddresses()).toEqual(["203.0.113.5:27015"]);
			expect((await enlistment()).data.open).toBe(true);
			const joined = await postJson("/api/renown/queue", {
				playlistId: "missions",
			});
			expect(joined.status).toBe(200);
			// The copy every visitor shares stays without addresses.
			const bootstrap = (await (
				await request("/api/renown/bootstrap")
			).json()) as {
				snapshot: { activity: { connectAddress: string | null }[] };
			};
			expect(bootstrap.snapshot.activity[0]?.connectAddress).toBeNull();
		});
	});

	test("a guest sees the count and cannot enlist", async () => {
		await closed(async () => {
			const look = await enlistment();
			expect(look.response.status).toBe(200);
			expect(look.response.headers.get("cache-control")).toContain("no-store");
			expect(look.data).toEqual({ me: null, open: false, recruits: 0 });
			const guest = await postJson("/api/renown/enlistment", {});
			expect(guest.status).toBe(401);
			expect(database.documents("renown_enlistments")).toHaveLength(0);
		});
	});

	test("each account enlists once and keeps its number", async () => {
		await closed(async () => {
			setSession(recruit);
			expect((await enlistment()).data.me).toBeNull();
			const first = await enlistment({});
			expect(first.response.status).toBe(200);
			expect(first.data.recruits).toBe(1);
			expect(first.data.me).toMatchObject({
				email: null,
				number: 1,
				region: null,
				steam: true,
			});

			setSession(emailOnly);
			const second = await enlistment({
				email: "Merc@Example.com",
				region: "eu",
			});
			expect(second.data.recruits).toBe(2);
			expect(second.data.me).toMatchObject({
				email: "merc@example.com",
				number: 2,
				region: "eu",
				steam: false,
			});

			// Enlisting again changes what was asked for and nothing else.
			setSession(recruit);
			const again = await enlistment({ region: "asia" });
			expect(again.data.recruits).toBe(2);
			expect(again.data.me).toMatchObject({
				enlistedAt: first.data.me?.enlistedAt,
				number: 1,
				region: "asia",
			});
			expect((await enlistment()).data.me).toEqual(again.data.me);

			// A field left out stays; null takes the address off the list.
			setSession(emailOnly);
			expect((await enlistment({})).data.me?.email).toBe("merc@example.com");
			const cleared = await enlistment({ email: null });
			expect(cleared.data.me).toMatchObject({ email: null, region: "eu" });
			expect(database.documents("renown_enlistments")).toHaveLength(2);
		});
	});

	test("refuses a malformed enlistment and one sent from another site", async () => {
		setSession(recruit);
		for (const body of [
			{ region: "moon" },
			{ email: "not-an-address" },
			{ number: 1 },
			[],
		]) {
			expect((await postJson("/api/renown/enlistment", body)).status).toBe(400);
		}
		const foreign = await postJson(
			"/api/renown/enlistment",
			{},
			{ origin: "https://evil.example" }
		);
		expect(foreign.status).toBe(403);
		const form = await request("/api/renown/enlistment", {
			body: "region=eu",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_enlistments")).toHaveLength(0);
	});

	test("answers a look and refuses to enlist while the database is down", async () => {
		setSession(recruit);
		downCollections.add("*");
		const look = await enlistment();
		expect(look.response.status).toBe(200);
		expect(look.data).toEqual({ me: null, open: true, recruits: 0 });
		expect((await postJson("/api/renown/enlistment", {})).status).toBe(503);
	});

	test("only an admin reads who enlisted, and the notice list holds only those who asked", async () => {
		setSession(recruit);
		await enlistment({ region: "eu" });
		setSession(emailOnly);
		await enlistment({ email: "merc@example.com", region: "eu" });

		for (const path of [
			"/api/renown/admin/enlistments",
			"/api/renown/admin/enlistments?format=csv",
		]) {
			expect((await request(path)).status).toBe(403);
			setSession(null);
			expect((await request(path)).status).toBe(403);
			setSession(emailOnly);
		}

		setSession(admin);
		const summary = (await (
			await request("/api/renown/admin/enlistments")
		).json()) as {
			byDay: { count: number; day: string }[];
			byRegion: Record<string, number>;
			latest: { name: string; number: number; steamId: string | null }[];
			total: number;
			withEmail: number;
			withSteam: number;
		};
		expect(summary).toMatchObject({ total: 2, withEmail: 1, withSteam: 1 });
		expect(summary.byRegion).toMatchObject({ eu: 2, unset: 0 });
		expect(summary.byDay.at(-1)).toEqual({
			count: 2,
			day: new Date().toISOString().slice(0, 10),
		});
		expect(summary.latest.map((entry) => entry.number)).toEqual([2, 1]);
		expect(summary.latest[1]?.steamId).toBe(steamId);

		const csv = await request("/api/renown/admin/enlistments?format=csv");
		expect(csv.headers.get("content-type")).toContain("text/csv");
		expect(csv.headers.get("cache-control")).toContain("no-store");
		const lines = (await csv.text()).trim().split("\r\n");
		expect(lines).toHaveLength(2);
		// A name a spreadsheet would run as a formula is defused.
		expect(lines[1]).toStartWith(
			`"2","'=Example Email","merc@example.com","eu","",`
		);
	});
});
