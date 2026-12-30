import {
	afterAll,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import {
	checkGauntletPopfile,
	newPlayerMission,
	type OwnPlayerMission,
	PLAYER_MISSION_LIMITS,
	type PlayerMission,
	playerMissionRoutes,
	type SharedPlayerMission,
} from "@renown/game-data";

import { CHAT_BLOCKLIST } from "./chat/chat-blocklist";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_ORIGIN,
	type TestSession,
} from "./test-helpers/route-app";

// Example data only: the players, ids and missions below are made up.

const database = createFakeMongoClient();
let session: TestSession | null = null;
const testEnv = createTestEnv();
const mockModules = () =>
	mockRouteModules({
		collection: (name) => database.collection(name),
		env: testEnv,
		session: () => session,
	});
mockModules();

const { default: app } = await import("./index");
const { forgetPlayerMissionRates } = await import("./player-mission-rate");
const { request } = createRequests(app);

const ada = { user: { id: "mission-maker-1", name: "Example Gray" } };
const ben = { user: { id: "mission-maker-2", name: "Example Mann" } };
const mod = { user: { id: "mission-mod", name: "Example Mod", role: "mod" } };
const ADA_STEAM = "76561198000004001";
const ID = "abcdefghijk1";
const NOW = Date.parse("2026-12-20T12:00:00.000Z");
const MINE = "/api/renown/mission-maker";
const SHARED = "/api/renown/player-missions";
const TAKEDOWN = `/api/renown/admin/player-missions/${ID}/takedown`;

const mission = (change: Partial<PlayerMission> = {}): PlayerMission => ({
	...newPlayerMission(),
	title: "Two Cities Again",
	...change,
});

const send = (method: string, path: string, body?: unknown, origin?: string) =>
	request(path, {
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
		headers: {
			"content-type": "application/json",
			...(origin ? { origin } : {}),
		},
		method,
	});

const save = (
	made: unknown = mission(),
	revision = 0,
	id = ID
): Promise<Response> =>
	send("PUT", `${MINE}/${id}`, { mission: made, revision });

const share = (revision = 1): Promise<Response> =>
	send("POST", `${MINE}/${ID}/share`, { revision });

async function own(response: Response): Promise<OwnPlayerMission> {
	expect(response.status).toBe(200);
	return (await response.json()) as OwnPlayerMission;
}

async function shareOne(made = mission()): Promise<void> {
	session = ada;
	await own(await save(made));
	await own(await share());
}

beforeEach(() => {
	mockModules();
	database.clear();
	forgetPlayerMissionRates();
	setSystemTime(new Date(NOW));
	session = ada;
	database.seed("account", [
		{ accountId: ADA_STEAM, providerId: "steam", userId: ada.user.id },
	]);
});

afterAll(() => {
	setSystemTime();
});

describe("a draft", () => {
	test("is saved, listed and opened again", async () => {
		const made = await own(await save());
		expect(made).toMatchObject({
			id: ID,
			mission: mission(),
			revision: 1,
			shared: null,
			takenDown: null,
		});
		const list = await request(MINE);
		expect(list.headers.get("cache-control")).toBe("private, no-store");
		expect(await list.json()).toEqual({ missions: [made] });
		expect(await own(await request(`${MINE}/${ID}`))).toEqual(made);
	});

	test("saved twice by a retry changes nothing", async () => {
		await own(await save());
		expect((await own(await save())).revision).toBe(1);
		const changed = mission({ startingCurrency: 900 });
		expect((await own(await save(changed, 1))).revision).toBe(2);
		expect((await own(await save(changed, 1))).revision).toBe(2);
	});

	test("an old tab cannot write over a newer save", async () => {
		await own(await save());
		await own(await save(mission({ startingCurrency: 900 }), 1));
		const old = await save(mission({ startingCurrency: 100 }), 1);
		expect(old.status).toBe(409);
		const kept = await own(await request(`${MINE}/${ID}`));
		expect(kept.mission.startingCurrency).toBe(900);
	});

	test("a deleted one does not come back with a late save", async () => {
		await own(await save());
		expect((await send("DELETE", `${MINE}/${ID}`)).status).toBe(200);
		expect((await send("DELETE", `${MINE}/${ID}`)).status).toBe(200);
		expect((await save(mission(), 1)).status).toBe(404);
	});

	test("is private to its maker", async () => {
		await own(await save());
		session = ben;
		expect(await (await request(MINE)).json()).toEqual({ missions: [] });
		expect((await request(`${MINE}/${ID}`)).status).toBe(404);
		expect((await request(`${MINE}/${ID}/mission.pop`)).status).toBe(404);
		expect((await save(mission({ title: "Mine now" }), 1)).status).toBe(404);
		expect((await share()).status).toBe(404);
		expect((await send("DELETE", `${MINE}/${ID}/share`)).status).toBe(404);
		await send("DELETE", `${MINE}/${ID}`);
		expect((await request(`${SHARED}/${ID}`)).status).toBe(404);
		session = ada;
		await own(await request(`${MINE}/${ID}`));
	});

	test("needs a session and our own site", async () => {
		expect(
			(
				await send(
					"PUT",
					`${MINE}/${ID}`,
					{ mission: mission(), revision: 0 },
					"https://example.com"
				)
			).status
		).toBe(403);
		expect(
			(
				await send(
					"PUT",
					`${MINE}/${ID}`,
					{ mission: mission(), revision: 0 },
					TEST_ORIGIN
				)
			).status
		).toBe(200);
		session = null;
		expect((await request(MINE)).status).toBe(401);
		expect((await save()).status).toBe(401);
		expect((await share()).status).toBe(401);
	});

	test("one account keeps a set number of them", async () => {
		database.seed(
			"renown_player_missions",
			Array.from({ length: PLAYER_MISSION_LIMITS.perAccount }, (_, index) => ({
				_id: `mission${String(index).padStart(5, "0")}`,
				mission: mission(),
				owner: ada.user.id,
				revision: 1,
				shared: null,
				takenDown: null,
				updatedAt: new Date(NOW),
			}))
		);
		expect((await save()).status).toBe(403);
		session = ben;
		expect((await save()).status).toBe(200);
	});

	test("too many saves in a minute have to wait", async () => {
		await own(await save());
		let last = 200;
		for (let index = 0; index < 60; index++) {
			last = (await save()).status;
		}
		expect(last).toBe(429);
		setSystemTime(new Date(NOW + 61_000));
		expect((await save()).status).toBe(200);
	});
});

describe("what a save refuses", () => {
	test.each([
		["popfile text", { ...mission(), popfile: "WaveSchedule { }" }],
		["an unknown map", mission({ map: "mvm_decoy\n#base evil.pop" })],
		["credits over the cap", mission({ startingCurrency: 1_000_000 })],
		["nothing", null],
	])("%s", async (_, made) => {
		const refused = await save(made);
		expect(refused.status).toBe(400);
		expect(((await refused.json()) as { error: string }).error).toBeTruthy();
		expect(database.documents("renown_player_missions")).toHaveLength(0);
	});

	test("an id we do not make, and a body far too large", async () => {
		expect((await save(mission(), 0, "short")).status).toBe(404);
		expect(
			(await save({ ...mission(), description: "a".repeat(50_000) })).status
		).toBe(413);
	});

	test("blocked words are masked, markup stays text", async () => {
		const word = CHAT_BLOCKLIST.find((entry) => !entry.prefix)?.word ?? "";
		const made = await own(
			await save(mission({ title: `<b>Big</b> ${word} Rock` }))
		);
		expect(made.mission.title).toBe(
			`<b>Big</b> ${"*".repeat(word.length)} Rock`
		);
	});
});

describe("a shared mission", () => {
	test("has a page anyone can read", async () => {
		await shareOne();
		session = null;
		const page = await request(`${SHARED}/${ID}`);
		expect(page.headers.get("cache-control")).toStartWith("public");
		const shared = (await page.json()) as SharedPlayerMission;
		expect(shared).toEqual({
			id: ID,
			maker: { name: "Example Gray", steamId: ADA_STEAM },
			mission: mission(),
			sharedAt: new Date(NOW).toISOString(),
		});
		expect(JSON.stringify(shared)).not.toContain(ada.user.id);
	});

	test("keeps showing the shared copy until it is shared again", async () => {
		await shareOne();
		const changed = await own(
			await save(mission({ title: "Two Cities Later" }), 1)
		);
		expect(changed.shared?.current).toBe(false);
		const title = async () =>
			((await (await request(`${SHARED}/${ID}`)).json()) as SharedPlayerMission)
				.mission.title;
		expect(await title()).toBe("Two Cities Again");
		const again = await own(await share(2));
		expect(again.shared?.current).toBe(true);
		expect(await title()).toBe("Two Cities Later");
	});

	test("an old tab does not share a newer save it never showed", async () => {
		await shareOne();
		await own(await save(mission({ title: "Two Cities Later" }), 1));
		expect((await share(1)).status).toBe(409);
		expect((await send("POST", `${MINE}/${ID}/share`)).status).toBe(400);
		const page = await request(`${SHARED}/${ID}`);
		const { mission: shown } = (await page.json()) as SharedPlayerMission;
		expect(shown.title).toBe("Two Cities Again");
	});

	test("an unfinished one cannot be shared or downloaded", async () => {
		await own(await save(mission({ title: "" })));
		const refused = await share();
		expect(refused.status).toBe(422);
		expect((await request(`${MINE}/${ID}/mission.pop`)).status).toBe(422);
		expect((await request(`${SHARED}/${ID}`)).status).toBe(404);
	});

	test("its maker takes it down and keeps the draft", async () => {
		await shareOne();
		const left = await own(await send("DELETE", `${MINE}/${ID}/share`));
		expect(left.shared).toBeNull();
		expect((await request(`${SHARED}/${ID}`)).status).toBe(404);
		expect((await request(`${SHARED}/${ID}/mission.pop`)).status).toBe(404);
	});
});

describe("the popfile", () => {
	test("is a file TF2 can read, with the shared page named in it", async () => {
		await shareOne();
		session = null;
		const file = await request(`${SHARED}/${ID}/mission.pop`);
		expect(file.status).toBe(200);
		expect(file.headers.get("content-disposition")).toBe(
			'attachment; filename="mvm_decoy_two_cities_again.pop"'
		);
		expect(file.headers.get("x-content-type-options")).toBe("nosniff");
		const text = await file.text();
		expect(text).toContain(`renown.tf/workshop/${ID}`);
		const routes = playerMissionRoutes("mvm_decoy");
		expect(routes && checkGauntletPopfile(text, routes)).toEqual([]);
	});

	test("the maker's own copy needs no page", async () => {
		await own(await save());
		const file = await request(`${MINE}/${ID}/mission.pop`);
		expect(file.status).toBe(200);
		expect(file.headers.get("cache-control")).toBe("private, no-store");
	});
});

describe("staff", () => {
	test("take a page down with a reason, and can put it back", async () => {
		await shareOne();
		session = mod;
		expect((await send("POST", TAKEDOWN, { reason: " " })).status).toBe(400);
		const reason = "The name is not for this site";
		expect((await send("POST", TAKEDOWN, { reason })).status).toBe(200);
		expect((await send("POST", TAKEDOWN, { reason: "b" })).status).toBe(200);
		expect((await request(`${SHARED}/${ID}`)).status).toBe(404);
		expect((await request(`${SHARED}/${ID}/mission.pop`)).status).toBe(404);

		session = ada;
		const mine = await request(`${MINE}/${ID}`);
		const text = await mine.text();
		expect(JSON.parse(text).takenDown.reason).toBe(reason);
		expect(text).not.toContain("mission-mod");
		expect((await share()).status).toBe(403);

		session = mod;
		expect((await send("DELETE", TAKEDOWN)).status).toBe(200);
		expect((await request(`${SHARED}/${ID}`)).status).toBe(200);
	});

	test("put back only a page that staff took down", async () => {
		const back = async () => {
			const answer = await send("DELETE", TAKEDOWN);
			const { error } = (await answer.json()) as { error?: string };
			return [answer.status, error?.includes("did not take this page down")];
		};
		session = mod;
		expect(await back()).toEqual([404, true]);
		await shareOne();
		session = ada;
		await send("DELETE", `${MINE}/${ID}/share`);
		session = mod;
		// Its maker stopped sharing it: that is not for staff to undo.
		expect(await back()).toEqual([404, true]);

		session = ada;
		await share();
		session = mod;
		await send("POST", TAKEDOWN, { reason: "Example reason" });
		expect((await send("DELETE", TAKEDOWN)).status).toBe(200);
		// Pressed again: the page is up, and it says there was nothing to do.
		expect(await back()).toEqual([404, true]);
		expect((await request(`${SHARED}/${ID}`)).status).toBe(200);
	});

	test("nobody else can, and a private draft is not theirs to close", async () => {
		await shareOne();
		for (const other of [null, ada, ben]) {
			session = other;
			expect((await send("POST", TAKEDOWN, { reason: "no" })).status).toBe(403);
			expect((await send("DELETE", TAKEDOWN)).status).toBe(403);
		}
		session = ada;
		await send("DELETE", `${MINE}/${ID}/share`);
		session = mod;
		expect((await send("POST", TAKEDOWN, { reason: "no" })).status).toBe(404);
	});
});
