import { beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { CONTRACTS, MVM_MISSIONS, PRESENCE_EVENT } from "@renown/game-data";

import { type BusEvent, eventBus } from "./events";
import {
	database,
	downCollections,
	postJson,
	request,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

useRenownRoutes();

// A merc who just joined a server is on the team screen or in spectator
// before they play. The live report names them with their team, so their
// Play page finds the match at once; they get no class, life or earnings.

describe("Live match: mercs still joining", () => {
	const you = "76561198000000021";
	const squadmate = "76561198000000022";
	const headers = { authorization: `Bearer ${syncToken}` };
	const mission = MVM_MISSIONS[0];
	const contractId = CONTRACTS[0]?.id ?? "";

	function player(
		uid: number,
		steamId: string,
		overrides: Record<string, unknown> = {}
	) {
		return {
			alive: true,
			bot: false,
			classId: "soldier",
			credits: 0,
			damage: 0,
			healing: 0,
			name: `Merc ${uid}`,
			steamId,
			support: 0,
			tankDamage: 0,
			uid,
			...overrides,
		};
	}

	function report(players: unknown[]) {
		return {
			connectAddress: "203.0.113.10:27017",
			ducksEarned: 0,
			label: "aot-01",
			map: mission?.mapId ?? "mvm_decoy",
			maxPlayers: 6,
			missionId: mission?.id ?? "",
			mode: "rift",
			phase: "setup",
			players,
			runId: "run-joining",
			serverId: "expeditions-01",
			startedAt: new Date(Date.now() - 30_000).toISOString(),
			syncedAt: new Date().toISOString(),
			wave: 1,
			waveStars: [],
		};
	}

	async function readLiveAs(userId: string, steamId: string) {
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId },
		]);
		setSession({ user: { id: userId, name: "Example Merc" } });
		const response = await request("/api/renown/live");
		return (await response.json()) as {
			match: { players: Array<Record<string, unknown>> } | null;
		};
	}

	beforeEach(() => {
		database.clear();
		downCollections.clear();
		setSession(null);
		setSystemTime();
	});

	test("each merc is told at once when they join and leave a server", async () => {
		const events: BusEvent[] = [];
		const subscription = eventBus().subscribe(
			[`queue:${you}`, `queue:${squadmate}`],
			(event) => {
				events.push(event);
			}
		);
		const send = async (players: unknown[]) =>
			(await postJson("/api/renown/server-live", report(players), headers))
				.status;
		expect(await send([player(7, you)])).toBe(202);
		expect(await send([player(7, you), player(3, squadmate)])).toBe(202);
		// The same mercs again: nothing changed, nothing is sent.
		expect(await send([player(7, you), player(3, squadmate)])).toBe(202);
		expect(await send([])).toBe(202);
		subscription.unsubscribe();
		expect(
			events.map((event) => [event.topic, event.type, event.data])
		).toEqual([
			[
				`queue:${you}`,
				PRESENCE_EVENT,
				{ inGame: true, serverId: "expeditions-01" },
			],
			[
				`queue:${squadmate}`,
				PRESENCE_EVENT,
				{ inGame: true, serverId: "expeditions-01" },
			],
			[
				`queue:${you}`,
				PRESENCE_EVENT,
				{ inGame: false, serverId: "expeditions-01" },
			],
			[
				`queue:${squadmate}`,
				PRESENCE_EVENT,
				{ inGame: false, serverId: "expeditions-01" },
			],
		]);
	});

	test("a merc on the team screen alone is in the match", async () => {
		const sent = report([
			player(7, you, { alive: false, classId: undefined, team: "none" }),
		]);
		expect(
			(await postJson("/api/renown/server-live", sent, headers)).status
		).toBe(202);
		const stored = database.documents("renown_live_matches");
		expect(stored).toHaveLength(1);
		expect(stored[0]?.steamIds).toEqual([you]);
		const body = await readLiveAs("merc-joining-1", you);
		expect(body.match?.players).toHaveLength(1);
		expect(body.match?.players[0]).toMatchObject({
			alive: false,
			classId: null,
			isYou: true,
			team: "none",
		});
	});

	test("a spectator is found too, and the team reads as merc otherwise", async () => {
		await postJson(
			"/api/renown/server-live",
			report([
				player(3, squadmate),
				player(8, you, { alive: false, classId: undefined, team: "spectator" }),
			]),
			headers
		);
		const players = (await readLiveAs("merc-joining-2", you)).match?.players;
		expect(players?.map((row) => row.team)).toEqual(["merc", "spectator"]);
		expect(players?.[1]?.isYou).toBe(true);
	});

	test("a merc still joining earns nothing, whatever the server sent", async () => {
		await postJson(
			"/api/renown/server-live",
			report([
				player(9, you, {
					classId: "medic",
					contracts: [{ id: contractId, progress: 5, startProgress: 1 }],
					team: "none",
					xpEarned: 300,
				}),
			]),
			headers
		);
		const stored = database.documents("renown_live_matches")[0] as {
			players: Array<Record<string, unknown>>;
		};
		expect(stored.players[0]).toMatchObject({ alive: false, team: "none" });
		expect(stored.players[0]?.classId).toBeUndefined();
		expect(stored.players[0]?.contracts).toBeUndefined();
		expect(stored.players[0]?.xpEarned).toBeUndefined();
		const body = (await readLiveAs("merc-joining-3", you)) as {
			match: { contracts: unknown[]; xpEarned: number } | null;
		};
		expect(body.match?.contracts).toEqual([]);
		expect(body.match?.xpEarned).toBe(0);
	});

	test("an unknown team is refused, and a plugin without it still works", async () => {
		expect(
			(
				await postJson(
					"/api/renown/server-live",
					report([player(10, you, { team: "blue" })]),
					headers
				)
			).status
		).toBe(400);
		expect(database.documents("renown_live_matches")).toHaveLength(0);
		expect(
			(
				await postJson(
					"/api/renown/server-live",
					report([player(10, you)]),
					headers
				)
			).status
		).toBe(202);
		const players = (await readLiveAs("merc-joining-4", you)).match?.players;
		expect(players?.[0]).toMatchObject({ classId: "soldier", team: "merc" });
	});
});
