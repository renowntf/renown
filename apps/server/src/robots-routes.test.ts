import { describe, expect, setSystemTime, test } from "bun:test";
import {
	ada,
	ben,
	champ,
	clock,
	database,
	logRow,
	postReport,
	rapidFire,
	report,
	reportBody,
	request,
	robot,
	setCatalogDown,
	syncToken,
	useRobotsRoutes,
} from "./robots-routes-harness";

useRobotsRoutes();

describe("Reporting robots", () => {
	test("only a known game server with the sync token may report", async () => {
		expect((await postReport(reportBody([rapidFire]), null)).status).toBe(503);
		expect(
			(await postReport(reportBody([rapidFire]), "wrong-token")).status
		).toBe(503);
		const stranger = await postReport(
			reportBody([rapidFire], { serverId: "stranger-01" })
		);
		expect(stranger.status).toBe(403);
		expect(stranger.data.error).toBe("Unknown sync server");
		const form = await request("/api/renown/server-robots", {
			body: "x=1",
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/x-www-form-urlencoded",
			},
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_robot_batches")).toHaveLength(0);
		expect(database.documents("renown_robot_log")).toHaveLength(0);
	});

	test("a report of the wrong shape is refused", async () => {
		const refused = async (body: unknown) => {
			const answer = await postReport(body);
			expect(answer.status).toBe(400);
			expect(answer.data.error).toBe("Invalid robot report");
		};
		await refused(reportBody([rapidFire], { cheats: true }));
		await refused(reportBody([]));
		await refused(reportBody([rapidFire], { steamId: "123" }));
		await refused(reportBody([rapidFire], { syncedAt: "yesterday" }));
		await refused(reportBody([{ ...rapidFire, extra: 1 }]));
		await refused(reportBody([{ ...rapidFire, class: "civilian" }]));
		await refused(reportBody([{ ...rapidFire, seen: -1 }]));
		await refused(reportBody([{ ...rapidFire, seen: 1.5 }]));
		await refused(reportBody([{ ...rapidFire, destroyed: 5001 }]));
		await refused(reportBody([{ ...rapidFire, icon: "Soldier Spammer" }]));
		await refused(reportBody([{ ...rapidFire, name: "" }]));
		await refused(reportBody([{ ...rapidFire, name: "Bad\nName" }]));
		await refused(reportBody([{ ...rapidFire, name: "x".repeat(64) }]));
		await refused(reportBody([{ ...rapidFire, id: "Giant_Soldier" }]));
		await refused(
			reportBody(
				Array.from({ length: 49 }, (_, index) =>
					robot(`Example Robot ${index}`, `example-robot-${index}`)
				)
			)
		);
		const broken = await request("/api/renown/server-robots", {
			body: "{",
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/json",
			},
			method: "POST",
		});
		expect(broken.status).toBe(400);
		expect(database.documents("renown_robot_batches")).toHaveLength(0);
	});

	test("a report that breaks the robot rules is refused", async () => {
		const refused = async (body: unknown) => {
			const answer = await postReport(body);
			expect(answer.status).toBe(400);
			return answer.data.error;
		};
		expect(
			await refused(reportBody([{ ...rapidFire, id: "giant-soldier" }]))
		).toBe("Robot id does not match its name");
		expect(await refused(reportBody([rapidFire, { ...rapidFire }]))).toBe(
			"A robot is listed twice"
		);
		expect(
			await refused(reportBody([{ ...rapidFire, destroyed: 0, seen: 0 }]))
		).toBe("Robot entry reports nothing");
		expect(
			await refused(
				reportBody([
					robot("Tank", "boss-tank", { class: "tank", icon: "tank" }),
				])
			)
		).toBe("A Tank is logged as the tank");
		expect(database.documents("renown_robot_batches")).toHaveLength(0);
		expect(database.documents("renown_robot_log")).toHaveLength(0);
	});

	test("a report sent too far from the API's clock is refused", async () => {
		const body = reportBody([rapidFire]);
		setSystemTime(new Date(clock + 300_001));
		const late = await postReport(body);
		expect(late.status).toBe(409);
		setSystemTime(new Date(clock - 300_001));
		expect((await postReport(body)).status).toBe(409);
		expect(database.documents("renown_robot_log")).toHaveLength(0);
	});

	test("a first report starts the log and the catalog", async () => {
		const body = reportBody([rapidFire, champ], { missionId: "mvm_decoy" });
		const answer = await postReport(body);
		expect(answer.status).toBe(202);
		expect(answer.response.headers.get("cache-control")).toBe("no-store");
		expect(answer.data).toEqual({
			accepted: true,
			discovered: ["Giant Rapid Fire Soldier", "Heavyweight Champ"],
			duplicate: false,
		});
		const firstAt = new Date(clock);
		expect(logRow(ada.steamId, "giant-rapid-fire-soldier")).toEqual({
			_id: `${ada.steamId}:giant-rapid-fire-soldier`,
			boss: false,
			class: "soldier",
			destroyed: 0,
			firstDestroyedAt: null,
			firstMission: "mvm_decoy",
			firstSeenAt: firstAt,
			giant: true,
			icon: "soldier_spammer",
			lastSeenAt: firstAt,
			missions: ["mvm_decoy"],
			name: "Giant Rapid Fire Soldier",
			robotId: "giant-rapid-fire-soldier",
			seen: 2,
			steamId: ada.steamId,
		});
		expect(logRow(ada.steamId, "heavyweight-champ")).toMatchObject({
			destroyed: 3,
			firstDestroyedAt: firstAt,
			seen: 4,
		});
		expect(
			database
				.documents("renown_robots")
				.map((doc) => doc._id)
				.sort()
		).toEqual(["giant-rapid-fire-soldier", "heavyweight-champ"]);
		expect(
			database
				.documents("renown_robots")
				.find((doc) => doc._id === "heavyweight-champ")
		).toEqual({
			_id: "heavyweight-champ",
			boss: false,
			class: "heavy",
			firstSeenAt: firstAt,
			giant: false,
			icon: "heavy_champ",
			lastSeenAt: firstAt,
			missions: ["mvm_decoy"],
			name: "Heavyweight Champ",
		});
		expect(database.documents("renown_robot_batches")).toEqual([
			{ _id: `teufort-01:${ada.steamId}:batch-1`, createdAt: firstAt },
		]);
	});

	test("a later report adds to the counts and keeps the first identity", async () => {
		await report([rapidFire], { missionId: "mvm_decoy" });
		const firstAt = new Date(clock);
		const answer = await report(
			[{ ...rapidFire, destroyed: 1, icon: "soldier_crit", seen: 5 }, champ],
			{ missionId: "mvm_coaltown_intermediate", serverId: "expeditions-01" }
		);
		const secondAt = new Date(clock);
		expect(answer.discovered).toEqual(["Heavyweight Champ"]);
		expect(logRow(ada.steamId, "giant-rapid-fire-soldier")).toMatchObject({
			destroyed: 1,
			firstDestroyedAt: secondAt,
			firstMission: "mvm_decoy",
			firstSeenAt: firstAt,
			icon: "soldier_spammer",
			lastSeenAt: secondAt,
			missions: ["mvm_decoy", "mvm_coaltown_intermediate"],
			seen: 7,
		});
		expect(
			database
				.documents("renown_robots")
				.find((doc) => doc._id === "giant-rapid-fire-soldier")
		).toMatchObject({
			firstSeenAt: firstAt,
			icon: "soldier_spammer",
			lastSeenAt: secondAt,
			missions: ["mvm_decoy", "mvm_coaltown_intermediate"],
		});
		// Another merc meeting the same robot discovers it for themselves.
		const other = await report([rapidFire], { steamId: ben.steamId });
		expect(other.discovered).toEqual(["Giant Rapid Fire Soldier"]);
		expect(database.documents("renown_robots")).toHaveLength(2);
	});

	test("the same batch sent twice is counted once", async () => {
		const body = reportBody([champ]);
		expect((await postReport(body)).status).toBe(202);
		const again = await postReport(body);
		expect(again.status).toBe(200);
		expect(again.data).toEqual({
			accepted: true,
			discovered: [],
			duplicate: true,
		});
		expect(logRow(ada.steamId, "heavyweight-champ")).toMatchObject({
			destroyed: 3,
			seen: 4,
		});
		// The same batch name from another merc is another report.
		expect((await postReport({ ...body, steamId: ben.steamId })).status).toBe(
			202
		);
	});

	test("the first kill is dated once", async () => {
		await report([{ ...champ, destroyed: 0 }]);
		expect(logRow(ada.steamId, "heavyweight-champ")?.firstDestroyedAt).toBe(
			null
		);
		await report([champ]);
		const killedAt = new Date(clock);
		await report([champ]);
		await report([{ ...champ, destroyed: 0 }]);
		expect(logRow(ada.steamId, "heavyweight-champ")).toMatchObject({
			destroyed: 6,
			firstDestroyedAt: killedAt,
			seen: 16,
		});
	});

	test("an unnamed robot is its class, and the Tank is the tank", async () => {
		const scout = robot("Scout", "scout", { class: "scout", icon: "scout" });
		const unnamed = robot("TFBot", "medic", { class: "medic", icon: "medic" });
		const tank = robot("Tank", "tank", {
			boss: true,
			class: "tank",
			destroyed: 1,
			icon: "tank",
		});
		const answer = await report([scout, unnamed, tank]);
		expect(answer.discovered).toEqual(["Scout", "Medic", "Tank"]);
		expect(logRow(ada.steamId, "scout")).toMatchObject({
			class: "scout",
			name: "Scout",
		});
		expect(logRow(ada.steamId, "medic")).toMatchObject({
			class: "medic",
			name: "Medic",
		});
		expect(logRow(ada.steamId, "tank")).toMatchObject({
			boss: true,
			class: "tank",
			destroyed: 1,
			name: "Tank",
		});
	});

	test("discovered names at most eight robots", async () => {
		const names = [
			"Scout",
			"Soldier",
			"Pyro",
			"Medic",
			"Crit Soldier",
			"Blast Soldier",
			"Buff Soldier",
			"Black Box Soldier",
			"Crit Pyro",
			"Flare Pyro",
		];
		const answer = await report(
			names.map((name) => robot(name, name.toLowerCase().replaceAll(" ", "-")))
		);
		expect(answer.discovered).toEqual(names.slice(0, 8));
		expect(database.documents("renown_robot_log")).toHaveLength(names.length);
	});

	test("a robot with no place in the Book is counted, not discovered", async () => {
		const frozen = robot("Frozen Heavy", "frozen-heavy", {
			class: "heavy",
			destroyed: 2,
		});
		// A giant with no name of its own is the Book's Giant Soldier, and
		// Chrysus only comes in Attack on Teufort.
		const giant = robot("Soldier", "soldier", { giant: true });
		const chrysus = robot("Chrysus", "chrysus", { boss: true, giant: true });
		const answer = await report([frozen, giant, chrysus]);
		expect(answer.discovered).toEqual(["Soldier", "Chrysus"]);
		expect(logRow(ada.steamId, "frozen-heavy")).toMatchObject({
			destroyed: 2,
			seen: 1,
		});
		expect(database.documents("renown_robots")).toHaveLength(3);
	});

	test("a report that could not be stored can be sent again", async () => {
		const body = reportBody([champ]);
		setCatalogDown(true);
		expect((await postReport(body)).status).toBe(503);
		expect(database.documents("renown_robot_batches")).toHaveLength(0);
		setCatalogDown(false);
		expect((await postReport(body)).status).toBe(202);
		expect(database.documents("renown_robot_batches")).toHaveLength(1);
	});
});
