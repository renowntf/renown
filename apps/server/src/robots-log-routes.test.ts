import { describe, expect, test } from "bun:test";
import type { RobotCatalog, RobotLog } from "@renown/game-data";
import {
	ada,
	ben,
	champ,
	clock,
	database,
	getJson,
	logRow,
	rapidFire,
	report,
	request,
	robot,
	setAuthSession,
	START,
	useRobotsRoutes,
} from "./robots-routes-harness";

useRobotsRoutes();

/** Signed in, but no Steam account linked. */
const cy = { id: "robot-merc-3", name: "Example Newcomer" };

describe("Reading the robot log", () => {
	test("a guest has no own log", async () => {
		const response = await request("/api/renown/robots");
		expect(response.status).toBe(401);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
	});

	test("a merc with no linked Steam ID has an empty log", async () => {
		setAuthSession({ user: { id: cy.id, name: cy.name } });
		const { data, response } = await getJson<RobotLog>("/api/renown/robots");
		expect(data).toEqual({
			bosses: [],
			bossTotals: { defeated: 0, kindsDefeated: 0, kindsSeen: 0, seen: 0 },
			robots: [],
			steamId: null,
			totals: { destroyed: 0, kindsDestroyed: 0, kindsSeen: 0, seen: 0 },
		});
		expect(response.headers.get("cache-control")).toBe("private, no-store");
	});

	test("a merc reads their own log, oldest robot first", async () => {
		await report([champ]);
		const champAt = new Date(clock).toISOString();
		await report([rapidFire, { ...champ, destroyed: 0, seen: 1 }], {
			missionId: "mvm_mannworks",
		});
		const rapidAt = new Date(clock).toISOString();
		await report([rapidFire], { steamId: ben.steamId });

		setAuthSession({ user: { id: ada.id, name: ada.name } });
		const { data, response } = await getJson<RobotLog>("/api/renown/robots");
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(data.steamId).toBe(ada.steamId);
		expect(data.totals).toEqual({
			destroyed: 3,
			kindsDestroyed: 1,
			kindsSeen: 2,
			seen: 7,
		});
		expect(data.robots).toEqual([
			{
				boss: false,
				class: "heavy",
				destroyed: 3,
				firstDestroyedAt: champAt,
				firstMission: "mvm_decoy",
				firstSeenAt: champAt,
				giant: false,
				icon: "heavy_champ",
				id: "heavyweight-champ",
				lastSeenAt: rapidAt,
				missions: ["mvm_decoy", "mvm_mannworks"],
				name: "Heavyweight Champ",
				seen: 5,
			},
			{
				boss: false,
				class: "soldier",
				destroyed: 0,
				firstDestroyedAt: null,
				firstMission: "mvm_mannworks",
				firstSeenAt: rapidAt,
				giant: true,
				icon: "soldier_spammer",
				id: "giant-rapid-fire-soldier",
				lastSeenAt: rapidAt,
				missions: ["mvm_mannworks"],
				name: "Giant Rapid Fire Soldier",
				seen: 2,
			},
		]);
	});

	test("a robot met and never destroyed is one entry, new only once", async () => {
		const met = { ...champ, destroyed: 0, seen: 1 };
		expect((await report([met])).discovered).toEqual(["Heavyweight Champ"]);
		expect((await report([met])).discovered).toEqual([]);
		const { data } = await getJson<RobotLog>(
			`/api/renown/robots/player/${ada.steamId}`
		);
		expect(data.robots).toHaveLength(1);
		expect(data.robots[0]).toMatchObject({
			destroyed: 0,
			firstDestroyedAt: null,
			id: "heavyweight-champ",
			seen: 2,
		});
		expect(data.totals).toEqual({
			destroyed: 0,
			kindsDestroyed: 0,
			kindsSeen: 1,
			seen: 2,
		});
	});

	test("anybody reads a merc's log", async () => {
		await report([champ]);
		const { data, response } = await getJson<RobotLog>(
			`/api/renown/robots/player/${ada.steamId}`
		);
		expect(response.headers.get("cache-control")).toContain("public");
		expect(data.steamId).toBe(ada.steamId);
		expect(data.robots.map((entry) => entry.id)).toEqual(["heavyweight-champ"]);

		const unknown = await getJson<RobotLog>(
			"/api/renown/robots/player/76561198000003999"
		);
		expect(unknown.data).toEqual({
			bosses: [],
			bossTotals: { defeated: 0, kindsDefeated: 0, kindsSeen: 0, seen: 0 },
			robots: [],
			steamId: "76561198000003999",
			totals: { destroyed: 0, kindsDestroyed: 0, kindsSeen: 0, seen: 0 },
		});
		expect(
			(await request("/api/renown/robots/player/not-a-steam-id")).status
		).toBe(400);
	});

	test("a stored robot with broken fields does not break the log", async () => {
		const at = new Date(START);
		database.seed("renown_robot_log", [
			{
				_id: `${ada.steamId}:example-robot`,
				class: "pyro",
				destroyed: "many",
				firstSeenAt: at,
				missions: ["mvm_decoy", 7],
				robotId: "example-robot",
				steamId: ada.steamId,
			},
			{
				_id: `${ada.steamId}:no-class`,
				class: "civilian",
				firstSeenAt: at,
				robotId: "no-class",
				steamId: ada.steamId,
			},
			{
				_id: `${ada.steamId}:no-date`,
				class: "pyro",
				robotId: "no-date",
				steamId: ada.steamId,
			},
		]);
		const { data } = await getJson<RobotLog>(
			`/api/renown/robots/player/${ada.steamId}`
		);
		expect(data.robots).toEqual([
			{
				boss: false,
				class: "pyro",
				destroyed: 0,
				firstDestroyedAt: null,
				firstMission: "mvm_decoy",
				firstSeenAt: at.toISOString(),
				giant: false,
				icon: "",
				id: "example-robot",
				lastSeenAt: at.toISOString(),
				missions: ["mvm_decoy"],
				name: "Pyro",
				seen: 0,
			},
		]);
	});

	test("the plain Heavy under its old id is the Heavy", async () => {
		// The game server before 31 Dec 2026 named it after TF2's class name.
		const old = robot("Heavyweapons", "heavyweapons", {
			class: "heavy",
			icon: "heavy",
			seen: 2,
		});
		const heavy = robot("Heavy", "heavy", {
			class: "heavy",
			destroyed: 1,
			icon: "heavy",
			seen: 3,
		});
		expect((await report([old, heavy])).discovered).toEqual(["Heavy"]);
		expect(database.documents("renown_robot_log")).toHaveLength(1);
		const { data } = await getJson<RobotLog>(
			`/api/renown/robots/player/${ada.steamId}`
		);
		expect(data.robots).toHaveLength(1);
		expect(data.robots[0]).toMatchObject({
			destroyed: 1,
			id: "heavy",
			name: "Heavy",
			seen: 5,
		});
	});

	test("a row under the Heavy's old id adds up and is not new again", async () => {
		const at = new Date(START - 86_400_000);
		database.seed("renown_robot_log", [
			{
				_id: `${ada.steamId}:heavyweapons`,
				boss: false,
				class: "heavy",
				destroyed: 4,
				firstDestroyedAt: at,
				firstMission: "mvm_mannworks",
				firstSeenAt: at,
				giant: false,
				icon: "heavy",
				lastSeenAt: at,
				missions: ["mvm_mannworks"],
				name: "Heavyweapons",
				robotId: "heavyweapons",
				seen: 9,
				steamId: ada.steamId,
			},
		]);
		const heavy = robot("Heavy", "heavy", {
			class: "heavy",
			destroyed: 1,
			icon: "heavy",
		});
		expect((await report([heavy])).discovered).toEqual([]);
		const { data } = await getJson<RobotLog>(
			`/api/renown/robots/player/${ada.steamId}`
		);
		expect(data.robots).toEqual([
			{
				boss: false,
				class: "heavy",
				destroyed: 5,
				firstDestroyedAt: at.toISOString(),
				firstMission: "mvm_mannworks",
				firstSeenAt: at.toISOString(),
				giant: false,
				icon: "heavy",
				id: "heavy",
				lastSeenAt: new Date(clock).toISOString(),
				missions: ["mvm_mannworks", "mvm_decoy"],
				name: "Heavy",
				seen: 10,
			},
		]);
		// The old row is read, never rewritten.
		expect(logRow(ada.steamId, "heavyweapons")).toMatchObject({ seen: 9 });
	});

	test("the catalog lists every robot anybody has met, by id", async () => {
		await report([rapidFire, champ]);
		await report([robot("Tank", "tank", { class: "tank", icon: "tank" })], {
			steamId: ben.steamId,
		});
		database.seed("renown_robots", [
			...database.documents("renown_robots"),
			{ _id: "broken-robot", class: 3 },
		]);
		const { data, response } = await getJson<RobotCatalog>(
			"/api/renown/robots/catalog"
		);
		expect(response.headers.get("cache-control")).toContain("public");
		expect(data.robots.map((entry) => entry.id)).toEqual([
			"giant-rapid-fire-soldier",
			"heavyweight-champ",
			"tank",
		]);
		expect(data.robots[2]).toEqual({
			boss: false,
			class: "tank",
			giant: false,
			icon: "tank",
			id: "tank",
			missions: ["mvm_decoy"],
			name: "Tank",
		});
	});
});
