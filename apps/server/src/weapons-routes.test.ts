import { describe, expect, test } from "bun:test";
import { WEAPON_REPORT_MAX_WEAPONS, WEAPONS } from "@renown/game-data";

import {
	ada,
	BLACK_BOX,
	DIRECT_HIT,
	database,
	FESTIVE_ROCKET_LAUNCHER,
	keysFor,
	merc,
	NOT_A_WEAPON,
	postReport,
	report,
	reportBody,
	request,
	ROCKET_LAUNCHER,
	setTotalsDown,
	syncToken,
	totalsOf,
	useWeaponsRoutes,
} from "./weapons-routes-harness";

// Reporting weapons: who may report, what shape is taken, how counts are
// capped and how a report sent again is counted once. Ranks paid by
// reports are in weapons-ranks-routes.test.ts.

useWeaponsRoutes();

describe("Reporting weapons", () => {
	test("only a known game server with the sync token may report", async () => {
		const body = () =>
			reportBody([merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 60 })]);
		expect((await postReport(body(), null)).status).toBe(503);
		expect((await postReport(body(), "wrong-token")).status).toBe(503);
		const stranger = await postReport({ ...body(), serverId: "stranger-01" });
		expect(stranger.status).toBe(403);
		expect(stranger.data.error).toBe("Unknown sync server");
		const form = await request("/api/renown/server-weapons", {
			body: "x=1",
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/x-www-form-urlencoded",
			},
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_weapon_reports")).toHaveLength(0);
		expect(database.documents("renown_weapon_mastery")).toHaveLength(0);
	});

	test("a report of the wrong shape is refused", async () => {
		const refused = async (body: unknown) => {
			const answer = await postReport(body);
			expect(answer.status).toBe(400);
			expect(answer.data.error).toBe("Invalid weapon report");
		};
		const rocket = { defindex: ROCKET_LAUNCHER, kills: 5 };
		await refused(reportBody([merc(ada.steamId, rocket)], { cheats: true }));
		await refused(reportBody([merc("123", rocket)]));
		await refused(reportBody([merc(ada.steamId, rocket)], { reportId: "" }));
		await refused(reportBody([merc(ada.steamId, rocket)], { reportId: "a b" }));
		await refused(
			reportBody([merc(ada.steamId, rocket)], { serverId: "Teufort" })
		);
		await refused(reportBody([merc(ada.steamId, { defindex: 18.5 })]));
		await refused(reportBody([merc(ada.steamId, { defindex: -1 })]));
		await refused(
			reportBody([merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: "9" })])
		);
		const extra = { ...merc(ada.steamId, rocket), extra: 1 };
		await refused(reportBody([extra]));
		await refused(
			reportBody(
				Array.from({ length: 33 }, (_, index) =>
					merc(`765611980000080${String(index).padStart(2, "0")}`, rocket)
				)
			)
		);
		await refused(
			reportBody([
				merc(ada.steamId, ...Array.from({ length: 65 }, () => ({ ...rocket }))),
			])
		);
		const broken = await request("/api/renown/server-weapons", {
			body: "{",
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/json",
			},
			method: "POST",
		});
		expect(broken.status).toBe(400);
		expect(database.documents("renown_weapon_reports")).toHaveLength(0);
	});

	test("an oversized report is refused", async () => {
		const body = JSON.stringify({
			...reportBody([
				merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 5 }),
			]),
			padding: "x".repeat(300_000),
		});
		const answer = await postReport(body);
		expect(answer.status).toBe(413);
		expect(answer.data.error).toBe("Weapon report is too large");
		expect(database.documents("renown_weapon_mastery")).toHaveLength(0);
	});

	test("a Festive copy counts for its weapon, and unknown items are dropped", async () => {
		const news = await report([
			merc(
				ada.steamId,
				{ defindex: ROCKET_LAUNCHER, kills: 100 },
				{ defindex: FESTIVE_ROCKET_LAUNCHER, crits: 4, kills: 100 },
				{ defindex: NOT_A_WEAPON, kills: 500 }
			),
		]);
		expect(news).toEqual([
			{
				steamId: ada.steamId,
				strikes: [
					{
						key: "weapon:rocket-launcher:1",
						name: "Rocket Launcher I: Issued",
						title: "",
						xp: 100,
					},
				],
			},
		]);
		expect(totalsOf(ada.steamId)?.counts).toEqual({
			"rocket-launcher": { crits: 4, kills: 200 },
		});
	});

	test("counts are cut to the caps, also after a weapon's entries are added", async () => {
		await report([
			merc(
				ada.steamId,
				{ defindex: ROCKET_LAUNCHER, giants: -5, kills: 99_999 },
				{
					defindex: FESTIVE_ROCKET_LAUNCHER,
					kills: 1400,
					tankDamage: 5_000_000,
				},
				{
					defindex: DIRECT_HIT,
					headshots: 0,
					kills: 12.9,
					worn: Number.MAX_VALUE,
				}
			),
		]);
		expect(totalsOf(ada.steamId)?.counts).toEqual({
			"direct-hit": { kills: 12, worn: 2000 },
			"rocket-launcher": { kills: 1500, tankDamage: 1_000_000 },
		});
		// The next report adds to the lifetime totals.
		await report([merc(ada.steamId, { defindex: DIRECT_HIT, kills: 8 })]);
		expect(totalsOf(ada.steamId)?.counts["direct-hit"]).toEqual({
			kills: 20,
			worn: 2000,
		});
	});

	test("a merc's report keeps at most the first weapons the rules allow", async () => {
		const weapons = WEAPONS.slice(0, WEAPON_REPORT_MAX_WEAPONS + 6).map(
			(weapon) => ({ defindex: weapon.defindex, kills: 1 })
		);
		// An entry with nothing counted takes no place.
		await report([
			merc(ada.steamId, { defindex: BLACK_BOX, kills: 0 }, ...weapons),
		]);
		const kept = Object.keys(totalsOf(ada.steamId)?.counts ?? {});
		expect(kept).toHaveLength(WEAPON_REPORT_MAX_WEAPONS);
		expect(kept).toEqual(
			WEAPONS.slice(0, WEAPON_REPORT_MAX_WEAPONS).map((weapon) => weapon.id)
		);
	});

	test("the same report sent twice is counted once and answers the same news", async () => {
		const body = reportBody([
			merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 200 }),
		]);
		const first = await postReport(body);
		expect(first.status).toBe(200);
		expect(keysFor(first.data.news, ada.steamId)).toEqual([
			"weapon:rocket-launcher:1",
		]);
		const again = await postReport(body);
		expect(again.status).toBe(200);
		expect(again.response.headers.get("cache-control")).toBe("no-store");
		// The retry of a lost answer gets the same news; the rank was paid once.
		expect(again.data).toEqual(first.data);
		expect(totalsOf(ada.steamId)?.counts["rocket-launcher"]).toEqual({
			kills: 200,
		});
		expect(totalsOf(ada.steamId)?.paid).toEqual(["weapon:rocket-launcher:1"]);
		// The same report id from another server is another report.
		await report(
			[merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 10 })],
			{ reportId: body.reportId, serverId: "expeditions-01" }
		);
		expect(totalsOf(ada.steamId)?.counts["rocket-launcher"]).toEqual({
			kills: 210,
		});
	});

	test("a report that could not be stored can be sent again", async () => {
		const body = reportBody([
			merc(ada.steamId, { defindex: ROCKET_LAUNCHER, kills: 200 }),
		]);
		setTotalsDown(true);
		expect((await postReport(body)).status).toBe(503);
		expect(database.documents("renown_weapon_reports")).toHaveLength(0);
		setTotalsDown(false);
		const retry = await postReport(body);
		expect(retry.status).toBe(200);
		expect(keysFor(retry.data.news, ada.steamId)).toEqual([
			"weapon:rocket-launcher:1",
		]);
		expect(totalsOf(ada.steamId)?.counts["rocket-launcher"]).toEqual({
			kills: 200,
		});
	});
});
