import { describe, expect, setSystemTime, test } from "bun:test";
import type { GauntletPickRoundAnswer, RunPick } from "@renown/game-data";

import {
	ada,
	as,
	ben,
	cal,
	database,
	json,
	myPick,
	openRound,
	request,
	roundRequest,
	SERVER,
	START,
	useGauntletRoutes,
} from "./gauntlet-routes-harness";

// Gauntlet picks: the round the game server opens and the merc's pick page.
// Example data only: the mercs, servers and runs are made up (harness).

useGauntletRoutes();

describe("Gauntlet picks: the game server's round", () => {
	test("opens a round with one pick per merc and a 40 s deadline", async () => {
		const round = await openRound();
		expect(round.pickRoundId).toMatch(/^[a-f0-9]{32}$/);
		expect(round.expiresAt).toBe(new Date(START + 40_000).toISOString());
		expect(round.done).toBe(false);
		expect(round.picks.map((pick) => [pick.steamId, pick.chosen])).toEqual([
			[ada.steamId, null],
			[ben.steamId, null],
		]);
		expect(database.documents("renown_run_picks")).toHaveLength(2);
		const seconds = await openRound({ seconds: 20 });
		expect(seconds.expiresAt).toBe(new Date(START + 20_000).toISOString());
	});

	test("a merc whose name did not arrive keeps the round", async () => {
		const offers = ["phoenix"];
		const round = await openRound({
			mercs: [
				{ offers, steamId: ada.steamId },
				{ name: " ", offers, steamId: ben.steamId },
			],
		});
		expect(round.picks).toHaveLength(2);
		expect(
			database.documents("renown_run_picks").map((pick) => pick.name)
		).toEqual(["Merc", "Merc"]);
	});

	test("refuses a wrong token, an unknown server, perk or level", async () => {
		const noToken = await request(
			"/api/renown/server-picks",
			json("POST", roundRequest())
		);
		expect(noToken.status).toBe(503);
		for (const bad of [
			roundRequest({ serverId: "somebody-else" }),
			roundRequest({
				mercs: [{ name: "x", offers: ["nope"], steamId: ada.steamId }],
			}),
			roundRequest({
				mercs: [
					{ name: "x", offers: ["phoenix", "phoenix"], steamId: ada.steamId },
				],
			}),
			roundRequest({
				mercs: [
					{
						build: { rapid_fire: 3 },
						name: "x",
						offers: ["phoenix"],
						steamId: ada.steamId,
					},
				],
			}),
			roundRequest({ seconds: 600 }),
		]) {
			const response = await request(
				"/api/renown/server-picks",
				json("POST", bad, true)
			);
			expect(response.status).toBe(400);
		}
	});

	test("reads the choices back, and records picks taken in game", async () => {
		const round = await openRound();
		const path = `/api/renown/server-picks/${round.pickRoundId}`;
		const before = (await (
			await request(path, SERVER)
		).json()) as GauntletPickRoundAnswer;
		expect(before.done).toBe(false);
		const recorded = await request(
			`${path}/choices`,
			json(
				"POST",
				{
					choices: [
						{ offerId: "overheal", steamId: ben.steamId },
						{ offerId: "nope", steamId: ada.steamId },
					],
				},
				true
			)
		);
		expect(recorded.status).toBe(400);
		const menu = await request(
			`${path}/choices`,
			json(
				"POST",
				{ choices: [{ offerId: "overheal", steamId: ben.steamId }] },
				true
			)
		);
		expect(menu.status).toBe(200);
		const after = (await menu.json()) as GauntletPickRoundAnswer;
		expect(
			after.picks.find((pick) => pick.steamId === ben.steamId)?.chosen
		).toBe("overheal");
		// A perk the merc was not offered, or a second pick, changes nothing.
		await request(
			`${path}/choices`,
			json(
				"POST",
				{ choices: [{ offerId: "phoenix", steamId: ben.steamId }] },
				true
			)
		);
		await request(
			`${path}/choices`,
			json(
				"POST",
				{ choices: [{ offerId: "glass_cannon", steamId: ada.steamId }] },
				true
			)
		);
		const last = (await (
			await request(path, SERVER)
		).json()) as GauntletPickRoundAnswer;
		expect(last.picks.map((pick) => pick.chosen)).toEqual([null, "overheal"]);
		expect(
			(
				await request(
					"/api/renown/server-picks/0123456789abcdef0123456789abcdef",
					SERVER
				)
			).status
		).toBe(404);
		expect(
			(await request("/api/renown/server-picks/not-a-round", SERVER)).status
		).toBe(404);
		expect((await request(path)).status).toBe(503);
	});
});

describe("Gauntlet picks: the merc's page", () => {
	test("needs a signed-in Steam merc, and says when nothing is open", async () => {
		expect((await myPick()).status).toBe(401);
		as(cal);
		expect((await myPick()).status).toBe(409);
		as(ada);
		expect((await myPick()).status).toBe(404);
	});

	test("shows the merc's offers, build and squad from the perk catalog", async () => {
		await openRound();
		as(ada);
		const response = await myPick();
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("no-store");
		const pick = (await response.json()) as RunPick;
		expect(pick.mission).toBe("Gauntlet · Decoy");
		expect(pick.wave).toBe(5);
		expect(pick.round).toBe(2);
		expect(pick.chosen).toBeNull();
		// The page counts to the deadline by the API's clock.
		expect(pick.serverTime).toBe(new Date(START).toISOString());
		expect(
			pick.offers.map((offer) => [offer.id, offer.name, offer.quality])
		).toEqual([
			["steady_aim", "Steady Aim", "unique"],
			["rapid_fire", "Rapid Fire", "strange"],
			["phoenix", "Phoenix", "unusual"],
		]);
		expect(pick.offers[0]?.lines[0]).toEqual({
			kind: "up",
			text: "+8% damage",
		});
		expect(pick.build).toEqual([
			{
				icon: "tf_demoman_kill_x_with_directpipe",
				id: "quick_hands",
				name: "Quick Hands",
				quality: "unique",
				stacks: 1,
			},
		]);
		expect(
			pick.squad.map((merc) => [merc.name, merc.self, merc.picked])
		).toEqual([
			[ada.name, true, null],
			[ben.name, false, null],
		]);
	});

	test("takes one offer once, before the deadline, and the squad sees it", async () => {
		const round = await openRound();
		as(ada);
		const { pickId } = (await (await myPick()).json()) as RunPick;
		expect(
			(
				await request(
					"/api/renown/pick",
					json("POST", { offerId: "glass_cannon", pickId })
				)
			).status
		).toBe(400);
		const taken = await request(
			"/api/renown/pick",
			json("POST", { offerId: "rapid_fire", pickId })
		);
		expect(taken.status).toBe(200);
		expect(((await taken.json()) as RunPick).chosen).toBe("rapid_fire");
		expect(
			(
				await request(
					"/api/renown/pick",
					json("POST", { offerId: "phoenix", pickId })
				)
			).status
		).toBe(409);
		// Ben's page shows Ada's pick; Ben cannot take Ada's pick.
		as(ben);
		const bens = (await (await myPick()).json()) as RunPick;
		expect(
			bens.squad.find((merc) => merc.steamId === ada.steamId)?.picked
		).toEqual({
			icon: "upgrade_attackspeed",
			name: "Rapid Fire",
			quality: "strange",
		});
		expect(
			(
				await request(
					"/api/renown/pick",
					json("POST", { offerId: "rapid_fire", pickId })
				)
			).status
		).toBe(400);
		// The game server reads it.
		const read = (await (
			await request(`/api/renown/server-picks/${round.pickRoundId}`, SERVER)
		).json()) as GauntletPickRoundAnswer;
		expect(read.picks[0]?.chosen).toBe("rapid_fire");
	});

	test("a pick past its deadline is closed and no longer shown", async () => {
		await openRound();
		as(ben);
		const { pickId } = (await (await myPick()).json()) as RunPick;
		setSystemTime(new Date(START + 41_000));
		expect(
			(
				await request(
					"/api/renown/pick",
					json("POST", { offerId: "overheal", pickId })
				)
			).status
		).toBe(409);
		expect((await myPick()).status).toBe(404);
		expect(
			(
				await request(
					"/api/renown/pick",
					json("POST", { offerId: "overheal", pickId: "f".repeat(32) })
				)
			).status
		).toBe(409);
		expect(
			(await request("/api/renown/pick", json("POST", { offerId: "overheal" })))
				.status
		).toBe(400);
	});

	test("shows the newest open pick when a merc has two", async () => {
		await openRound({ wave: 5 });
		setSystemTime(new Date(START + 1000));
		await openRound({ round: 3, wave: 6 });
		as(ada);
		expect(((await (await myPick()).json()) as RunPick).wave).toBe(6);
	});
});
