import { describe, expect, test } from "bun:test";
import type {
	RobotCatalog,
	RobotLog,
	RobotReportEntry,
} from "@renown/game-data";
import {
	ada,
	ben,
	champ,
	clock,
	database,
	getJson,
	logRow,
	postReport,
	report,
	reportBody,
	robot,
	START,
	useRobotsRoutes,
} from "./robots-routes-harness";

useRobotsRoutes();

describe("Halloween bosses in the robot log", () => {
	const merasmus = robot("Merasmus", "halloween-merasmus", {
		boss: true,
		class: "halloween",
		icon: "",
	});
	const monoculus = robot("MONOCULUS!", "halloween-monoculus", {
		boss: true,
		class: "halloween",
		icon: "",
	});

	test("a boss is logged for the merc, and stays out of the robot catalog", async () => {
		const answer = await report([champ, merasmus], {
			missionId: "mvm_decoy_expedition",
		});
		expect(answer.discovered).toEqual(["Heavyweight Champ", "Merasmus"]);
		const metAt = new Date(clock);
		expect(logRow(ada.steamId, "halloween-merasmus")).toEqual({
			_id: `${ada.steamId}:halloween-merasmus`,
			boss: true,
			class: "halloween",
			destroyed: 0,
			firstDestroyedAt: null,
			firstMission: "mvm_decoy_expedition",
			firstSeenAt: metAt,
			giant: false,
			icon: "",
			lastSeenAt: metAt,
			missions: ["mvm_decoy_expedition"],
			name: "Merasmus",
			robotId: "halloween-merasmus",
			seen: 1,
			steamId: ada.steamId,
		});
		expect(database.documents("renown_robots").map((doc) => doc._id)).toEqual([
			"heavyweight-champ",
		]);
		const { data } = await getJson<RobotCatalog>("/api/renown/robots/catalog");
		expect(data.robots.map((entry) => entry.id)).toEqual(["heavyweight-champ"]);
	});

	test("a merc's log lists bosses apart from the robots", async () => {
		await report([champ, merasmus]);
		const metAt = new Date(clock).toISOString();
		await report([{ ...merasmus, destroyed: 1, seen: 0 }, monoculus], {
			missionId: "mvm_mannworks",
		});
		const downAt = new Date(clock).toISOString();
		// Met again, defeated again: the first dates stay.
		await report([{ ...merasmus, destroyed: 1 }]);
		const lastAt = new Date(clock).toISOString();

		const { data } = await getJson<RobotLog>(
			`/api/renown/robots/player/${ada.steamId}`
		);
		expect(data.robots.map((entry) => entry.id)).toEqual(["heavyweight-champ"]);
		expect(data.totals).toEqual({
			destroyed: 3,
			kindsDestroyed: 1,
			kindsSeen: 1,
			seen: 4,
		});
		expect(data.bosses).toEqual([
			{
				defeated: 2,
				firstDefeatedAt: downAt,
				firstMission: "mvm_decoy",
				firstSeenAt: metAt,
				id: "halloween-merasmus",
				lastSeenAt: lastAt,
				missions: ["mvm_decoy", "mvm_mannworks"],
				name: "Merasmus",
				seen: 2,
			},
			{
				defeated: 0,
				firstDefeatedAt: null,
				firstMission: "mvm_mannworks",
				firstSeenAt: downAt,
				id: "halloween-monoculus",
				lastSeenAt: downAt,
				missions: ["mvm_mannworks"],
				name: "MONOCULUS!",
				seen: 1,
			},
		]);
		expect(data.bossTotals).toEqual({
			defeated: 2,
			kindsDefeated: 1,
			kindsSeen: 2,
			seen: 3,
		});
		// Another merc has no boss page from this.
		const other = await getJson<RobotLog>(
			`/api/renown/robots/player/${ben.steamId}`
		);
		expect(other.data.bosses).toEqual([]);
	});

	test("a made-up boss, a wrong name or a robot on a boss id is refused", async () => {
		const refused = async (entry: RobotReportEntry) => {
			const answer = await postReport(reportBody([entry]));
			expect(answer.status).toBe(400);
			return answer.data.error;
		};
		expect(
			await refused({ ...merasmus, id: "halloween-pumpkin", name: "Pumpkin" })
		).toBe("Not a Halloween boss");
		expect(await refused({ ...merasmus, name: "Wizard" })).toBe(
			"Halloween boss name does not match its id"
		);
		expect(await refused({ ...merasmus, giant: true })).toBe(
			"A Halloween boss is a boss with no icon"
		);
		expect(
			await refused(robot("Halloween Merasmus", "halloween-merasmus"))
		).toBe("Only a Halloween boss has a Halloween boss id");
		expect(database.documents("renown_robot_log")).toHaveLength(0);
		expect(database.documents("renown_robot_batches")).toHaveLength(0);
	});

	test("a stored boss row outside the roster is left out", async () => {
		const at = new Date(START);
		database.seed("renown_robot_log", [
			{
				_id: `${ada.steamId}:halloween-pumpkin`,
				class: "halloween",
				destroyed: 4,
				firstSeenAt: at,
				robotId: "halloween-pumpkin",
				steamId: ada.steamId,
			},
			{
				_id: `${ada.steamId}:halloween-horsemann`,
				class: "halloween",
				destroyed: "many",
				firstSeenAt: at,
				name: "Old Name",
				robotId: "halloween-horsemann",
				steamId: ada.steamId,
			},
		]);
		const { data } = await getJson<RobotLog>(
			`/api/renown/robots/player/${ada.steamId}`
		);
		expect(data.robots).toEqual([]);
		expect(data.bosses).toEqual([
			{
				defeated: 0,
				firstDefeatedAt: null,
				firstMission: "",
				firstSeenAt: at.toISOString(),
				id: "halloween-horsemann",
				lastSeenAt: at.toISOString(),
				missions: [],
				name: "Horseless Headless Horsemann",
				seen: 0,
			},
		]);
	});
});
