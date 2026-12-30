import { beforeEach, describe, expect, test } from "bun:test";
import {
	SURGES_EVENT,
	type Surge,
	type SurgesAnswer,
	surgesAnswer,
	surgesForDay,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { eventBus } from "./events";
import {
	type Claim,
	DAY,
	DAY_START,
	database,
	json,
	MINUTE,
	merc,
	request,
	seedHeartbeats,
	serverPoll,
	setClock,
	signIn,
	sync,
	useSurgeRoutes,
} from "./surges-routes-harness";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";

useSurgeRoutes();

const { noticeSurgeStarting } = await import("./surge-notices");
const { readSurgeSetup } = await import("./surge-store");

const plan = surgesForDay(new Date(DAY_START));
const rush = plan.find((surge) => surge.kind === "double_xp")!;
const storm = plan.find((surge) => surge.kind === "overcharge")!;
const unix = (iso: string, seconds = 0) =>
	Math.floor(Date.parse(iso) / 1000) + seconds;

/** A quiet stretch of the day: nothing from `from` for at least `minutes`. */
function quietStretch(minutes: number): number {
	let from = DAY_START + 30 * MINUTE;
	for (const surge of plan) {
		if (Date.parse(surge.startsAt) - from >= minutes * MINUTE) return from;
		from = Date.parse(surge.endsAt) + 30 * MINUTE;
	}
	return from;
}

function claim(surge: Surge, xp: number, first = 10, last = 60): Claim {
	return {
		firstAt: unix(surge.startsAt, first),
		id: surge.id,
		kind: surge.kind,
		lastAt: unix(surge.startsAt, last),
		xp,
	};
}

describe("public and game server answers", () => {
	test("GET /surges answers what is on and the next 24 hours, as the day's plan says", async () => {
		setClock(Date.parse(rush.startsAt) + MINUTE);
		const response = await request("/api/renown/surges");
		expect(response.status).toBe(200);
		const answer = (await response.json()) as SurgesAnswer;
		expect(answer).toEqual(
			surgesAnswer(new Date(Date.parse(rush.startsAt) + MINUTE))
		);
		expect(answer.active?.id).toBe(rush.id);
		expect(answer.active?.kind).toBe("double_xp");
		expect(answer.upcoming.length).toBeGreaterThan(5);
		expect(Object.keys(answer.upcoming[0]!).sort()).toEqual([
			"endsAt",
			"flash",
			"id",
			"kind",
			"startsAt",
		]);
	});

	test("the game server answer needs the token, names the effects and gives Unix times", async () => {
		expect(
			(await request("/api/renown/surges/server?serverId=teufort-01")).status
		).toBe(503);
		expect((await serverPoll("nobody-01")).status).toBe(403);
		setClock(Date.parse(storm.startsAt) + MINUTE);
		const response = await serverPoll();
		expect(response.status).toBe(200);
		const answer = (await response.json()) as {
			active: Surge & { endsAtUnix: number; startsAtUnix: number };
			effects: {
				overcharge: {
					chargeRateCapPerMille: number;
					chargeRateTimes: number;
					killXpBonusPercent: number;
					shares: number[];
				};
			};
			nowUnix: number;
		};
		expect(answer.active.id).toBe(storm.id);
		expect(answer.active.startsAtUnix).toBe(unix(storm.startsAt));
		expect(answer.active.endsAtUnix - answer.active.startsAtUnix).toBe(15 * 60);
		expect(answer.nowUnix).toBe(unix(storm.startsAt, 60));
		expect(answer.effects.overcharge).toMatchObject({
			chargeRateCapPerMille: 600,
			chargeRateTimes: 3,
			killXpBonusPercent: 50,
			shares: [70, 22, 8],
		});
	});
});

describe("admin", () => {
	test("only an admin reads or changes the settings, and a broken edit is named", async () => {
		signIn("merc");
		expect((await request("/api/renown/admin/surges")).status).toBe(403);
		signIn("admin");
		const view = (await (await request("/api/renown/admin/surges")).json()) as {
			config: { double_xp: { perDay: number } };
			events: (Surge & { cancelled: boolean })[];
		};
		expect(view.config.double_xp.perDay).toBe(8);
		expect(view.events.length).toBeGreaterThan(12);
		const broken = await json("/api/renown/admin/surges/config", "PUT", {
			...view.config,
			double_xp: { enabled: true, minutes: 99, perDay: 8 },
		});
		expect(broken.status).toBe(400);
		expect(((await broken.json()) as { error: string }).error).toContain(
			"minutes"
		);
	});

	test("turning Storms off and changing the Rush count shows on the public answer", async () => {
		signIn("admin");
		const view = (await (await request("/api/renown/admin/surges")).json()) as {
			config: Record<string, unknown>;
		};
		const saved = await json("/api/renown/admin/surges/config", "PUT", {
			...view.config,
			double_xp: { enabled: true, minutes: 5, perDay: 3 },
			overcharge: { enabled: false, minutes: 15, perDay: 4 },
		});
		expect(saved.status).toBe(200);
		const answer = (await (
			await request("/api/renown/surges")
		).json()) as SurgesAnswer;
		expect(
			answer.upcoming.filter((surge) => surge.id.includes("20270303"))
		).toHaveLength(3);
		expect(answer.upcoming.some((surge) => surge.kind === "overcharge")).toBe(
			false
		);
	});

	test("start one now: it begins after the 10 minute notice, and not too close to another", async () => {
		signIn("admin");
		const at = quietStretch(120);
		setClock(at);
		const started = await json("/api/renown/admin/surges/start", "POST", {
			kind: "double_xp",
		});
		expect(started.status).toBe(201);
		const body = (await started.json()) as { started: Surge };
		expect(body.started.id).toBe("admin-20270303-1");
		expect(Date.parse(body.started.startsAt)).toBe(at + 10 * MINUTE);
		expect(body.started.flash).toBe(true);
		const answer = (await (
			await request("/api/renown/surges")
		).json()) as SurgesAnswer;
		expect(answer.upcoming[0]!.id).toBe("admin-20270303-1");
		const again = await json("/api/renown/admin/surges/start", "POST", {
			kind: "overcharge",
		});
		expect(again.status).toBe(409);
		expect(((await again.json()) as { error: string }).error).toContain(
			"minutes apart"
		);
		expect(
			(await json("/api/renown/admin/surges/start", "POST", { kind: "triple" }))
				.status
		).toBe(400);
	});

	test("a start and a cancel tell every open site, a refusal does not", async () => {
		const types: string[] = [];
		const subscription = eventBus().subscribe(["surges"], (event) => {
			types.push(event.type);
		});
		signIn("admin");
		setClock(quietStretch(120));
		const start = () =>
			json("/api/renown/admin/surges/start", "POST", { kind: "double_xp" });
		expect((await start()).status).toBe(201);
		expect(types).toEqual([SURGES_EVENT]);
		expect((await start()).status).toBe(409);
		expect(types).toHaveLength(1);
		await json("/api/renown/admin/surges/admin-20270303-1/cancel", "POST");
		expect(types).toEqual([SURGES_EVENT, SURGES_EVENT]);
		subscription.unsubscribe();
	});

	test("cancel an upcoming one; a started one or an unknown id cannot be", async () => {
		signIn("admin");
		setClock(Date.parse(rush.startsAt) - 20 * MINUTE);
		expect(
			(await json(`/api/renown/admin/surges/${rush.id}/cancel`, "POST")).status
		).toBe(200);
		const answer = (await (
			await request("/api/renown/surges")
		).json()) as SurgesAnswer;
		expect(answer.upcoming.some((surge) => surge.id === rush.id)).toBe(false);
		setClock(Date.parse(storm.startsAt) + MINUTE);
		expect(
			(await json(`/api/renown/admin/surges/${storm.id}/cancel`, "POST")).status
		).toBe(409);
		expect(
			(await json("/api/renown/admin/surges/dxp-20270303-77/cancel", "POST"))
				.status
		).toBe(404);
		expect(
			(await json("/api/renown/admin/surges/nope/cancel", "POST")).status
		).toBe(404);
	});
});

describe("Flash Rush", () => {
	test("after 30 minutes under 4 mercs with nothing due for an hour, one Rush starts 10 minutes on", async () => {
		const at = quietStretch(130);
		setClock(at);
		seedHeartbeats([1, 2]);
		await serverPoll();
		setClock(at + 20 * MINUTE);
		seedHeartbeats([3]);
		let answer = (await (await serverPoll()).json()) as SurgesAnswer;
		expect(answer.upcoming.some((surge) => surge.id.startsWith("flash-"))).toBe(
			false
		);
		setClock(at + 31 * MINUTE);
		seedHeartbeats([3]);
		answer = (await (await serverPoll()).json()) as SurgesAnswer;
		const flash = answer.upcoming.find((surge) =>
			surge.id.startsWith("flash-")
		)!;
		expect(flash.id).toBe("flash-20270303-1");
		expect(flash.kind).toBe("double_xp");
		expect(Date.parse(flash.startsAt)).toBe(at + 41 * MINUTE);
		expect(Date.parse(flash.endsAt) - Date.parse(flash.startsAt)).toBe(
			5 * MINUTE
		);
		// Stored, so the site and every server see the same one.
		const site = (await (
			await request("/api/renown/surges")
		).json()) as SurgesAnswer;
		expect(site.upcoming.some((surge) => surge.id === flash.id)).toBe(true);
	});

	test("a busy network or an event due within the hour adds none", async () => {
		const at = quietStretch(130);
		setClock(at);
		seedHeartbeats([2, 2]);
		await serverPoll();
		setClock(at + 40 * MINUTE);
		seedHeartbeats([2, 2]);
		const busy = (await (await serverPoll()).json()) as SurgesAnswer;
		expect(busy.upcoming.some((surge) => surge.id.startsWith("flash-"))).toBe(
			false
		);
		setClock(Date.parse(rush.startsAt) - 90 * MINUTE);
		seedHeartbeats([0]);
		await serverPoll();
		setClock(Date.parse(rush.startsAt) - 50 * MINUTE);
		const due = (await (await serverPoll()).json()) as SurgesAnswer;
		expect(due.upcoming.some((surge) => surge.id.startsWith("flash-"))).toBe(
			false
		);
	});

	test("at most 2 a day", async () => {
		database.seed(
			"renown_surge_extras",
			[1, 2].map((n) => ({
				_id: `flash-20270303-${n}`,
				createdAt: new Date(DAY_START + n * MINUTE),
				createdBy: "flash",
				endsAt: new Date(DAY_START + 20 * MINUTE + n * MINUTE),
				kind: "double_xp",
				source: "flash",
				startsAt: new Date(DAY_START + 15 * MINUTE + n * MINUTE),
			}))
		);
		const at = quietStretch(130);
		setClock(at);
		seedHeartbeats([0]);
		await serverPoll();
		setClock(at + 35 * MINUTE);
		const answer = (await (await serverPoll()).json()) as SurgesAnswer;
		expect(
			answer.upcoming.some((surge) => surge.id === "flash-20270303-3")
		).toBe(false);
	});
});

describe("surge XP on sync", () => {
	test("a report inside the window is paid through the XP grants, once", async () => {
		setClock(Date.parse(rush.endsAt) + MINUTE);
		const first = await sync([claim(rush, 240)]);
		expect(first.surges?.paid).toEqual([{ id: rush.id, xp: 240 }]);
		expect(first.birthday.grants).toEqual([
			{ label: "Double XP Rush", xp: 240 },
		]);
		// The same running total again pays nothing; a bigger one pays the rest.
		const replay = await sync([claim(rush, 240)]);
		expect(replay.surges?.paid).toEqual([]);
		expect(replay.birthday.grants).toEqual([]);
		const more = await sync([claim(rush, 300, 10, 200)]);
		expect(more.birthday.grants).toEqual([{ label: "Double XP Rush", xp: 60 }]);
	});

	test("outside the window, a made-up id, a wrong kind or the future: dropped, never paid", async () => {
		setClock(Date.parse(rush.endsAt) + MINUTE);
		const early = claim(rush, 100, -31, 20);
		const late = claim(rush, 100, 10, 5 * 60 + 31);
		const fake = { ...claim(rush, 100), id: "dxp-20270303-40" };
		const wrongKind = { ...claim(rush, 100), kind: "overcharge" as const };
		const answer = await sync([early, late, fake, wrongKind]);
		expect(answer.surges?.paid).toEqual([]);
		expect(answer.surges?.dropped.map((entry) => entry.reason)).toEqual([
			"bonus before the event started",
			"bonus after the event ended",
			"not a real event",
			"kind does not match the event",
		]);
		expect(answer.birthday.grants).toEqual([]);
		expect(database.documents("renown_xp_grants")).toHaveLength(0);
		// 30 seconds of clock difference either side is fine.
		const edge = await sync([claim(rush, 50, -29, 5 * 60 + 29)]);
		expect(edge.surges?.paid).toEqual([{ id: rush.id, xp: 50 }]);
		setClock(Date.parse(rush.startsAt) + MINUTE);
		const future = await sync([
			{
				...claim(rush, 10, 0, 4 * 60),
				id: rush.id,
				lastAt: unix(rush.startsAt, 4 * 60),
			},
		]);
		expect(future.surges?.dropped[0]?.reason).toBe("bonus in the future");
	});

	test("a Storm pays only from an Expedition, and a late report is dropped", async () => {
		setClock(Date.parse(storm.endsAt) + MINUTE);
		const mission = await sync([claim(storm, 75)], { mode: "rift" });
		expect(mission.surges?.dropped[0]?.reason).toBe(
			"Storm bonus outside an Expedition"
		);
		const expedition = await sync([claim(storm, 75)], { mode: "expedition" });
		expect(expedition.birthday.grants).toEqual([
			{ label: "Overcharge Storm", xp: 75 },
		]);
		setClock(Date.parse(storm.endsAt) + 7 * 60 * MINUTE);
		const stale = await sync([claim(storm, 150)], { mode: "expedition" });
		expect(stale.surges?.dropped[0]?.reason).toBe("report came too late");
	});

	test("one merc gets at most the cap from one event, across servers and sessions", async () => {
		setClock(Date.parse(rush.endsAt) + MINUTE);
		const big = await sync([claim(rush, 2500)]);
		expect(big.surges?.paid).toEqual([{ id: rush.id, xp: 2500 }]);
		expect(big.birthday.grants.map((grant) => grant.xp)).toEqual([
			1000, 1000, 500,
		]);
		const other = await sync([claim(rush, 2000, 20, 90)], {
			serverId: "expeditions-01",
		});
		expect(other.surges?.paid).toEqual([{ id: rush.id, xp: 500 }]);
		const more = await sync([claim(rush, 900, 30, 95)]);
		expect(more.surges?.paid).toEqual([]);
	});

	test("a cancelled event pays nothing, and an older plugin without the field still syncs", async () => {
		signIn("admin");
		setClock(Date.parse(rush.startsAt) - 20 * MINUTE);
		expect(
			(await json(`/api/renown/admin/surges/${rush.id}/cancel`, "POST")).status
		).toBe(200);
		setClock(Date.parse(rush.endsAt) + MINUTE);
		const answer = await sync([claim(rush, 100)]);
		expect(answer.surges?.dropped[0]?.reason).toBe("not a real event");
		const old = await sync(undefined);
		expect(old.surges).toBeNull();
	});
});

describe("reminders", () => {
	test("opt in, and a bell 10 minutes before, once per event", async () => {
		signIn("merc");
		expect(
			(await (await request("/api/renown/surges/remind")).json()) as {
				on: boolean;
			}
		).toEqual({ on: false });
		const set = await json("/api/renown/surges/remind", "POST", { on: true });
		expect(set.status).toBe(200);
		expect(
			(await (await request("/api/renown/surges/remind")).json()) as {
				on: boolean;
			}
		).toEqual({ on: true });
		setClock(Date.parse(storm.startsAt) - 9 * MINUTE);
		await serverPoll();
		await serverPoll();
		setClock(Date.parse(storm.startsAt) - 5 * MINUTE);
		await serverPoll();
		const bells = database
			.documents("renown_notifications")
			.filter(
				(doc) => doc.kind === "surge_starting" && doc.steamId === merc.steamId
			);
		expect(bells).toHaveLength(1);
		expect(String(bells[0]!.body)).toContain("Overcharge Storm in 9 min");
	});

	test("no bell without opting in, and a guest cannot opt in", async () => {
		setClock(Date.parse(storm.startsAt) - 9 * MINUTE);
		await serverPoll();
		expect(database.documents("renown_notifications")).toHaveLength(0);
		expect(
			(await json("/api/renown/surges/remind", "POST", { on: true })).status
		).toBe(401);
		void DAY;
	});

	describe("that stopped halfway", () => {
		const NOTICES = "renown_surge_notices";
		/** Three batches: 100, 100 and 50. */
		const MERCS = 250;
		const due = Date.parse(storm.startsAt) - 9 * MINUTE;

		/** Who was told, once per bell. */
		const told = () =>
			database
				.documents("renown_notifications")
				.filter((doc) => doc.kind === "surge_starting")
				.map((doc) => doc.steamId);

		beforeEach(() => {
			database.seed(
				"renown_surge_reminders",
				Array.from({ length: MERCS }, (_, index) => ({
					_id: `7656119800005${String(index).padStart(4, "0")}`,
					at: new Date(DAY_START),
					on: true,
				}))
			);
			setClock(due);
		});

		test("go on after a restart, to nobody twice", async () => {
			const now = new Date(due);
			const setup = await readSurgeSetup(database as unknown as Db, now);
			// The second write of the notice saves the place after one batch.
			const stopping = interruptedDb(database, NOTICES, 2, crash);
			await expect(noticeSurgeStarting(stopping, setup, now)).rejects.toThrow(
				"Example crash"
			);
			expect(told()).toHaveLength(100);
			// The API that stopped may still be at it: not yet.
			await serverPoll();
			expect(told()).toHaveLength(100);
			setClock(due + MINUTE);
			await serverPoll();
			await serverPoll("expeditions-01");
			expect(told()).toHaveLength(MERCS);
			expect(new Set(told()).size).toBe(MERCS);
		});

		test("two polls at once tell each merc once", async () => {
			await Promise.all([serverPoll(), serverPoll("expeditions-01")]);
			expect(told()).toHaveLength(MERCS);
			expect(new Set(told()).size).toBe(MERCS);
		});

		test("one begun by an API before this change is finished", async () => {
			database.seed(NOTICES, [{ _id: storm.id, at: new Date(due) }]);
			await serverPoll();
			expect(new Set(told()).size).toBe(MERCS);
			expect(database.documents(NOTICES)[0]?.doneAt).toBeInstanceOf(Date);
		});
	});
});
