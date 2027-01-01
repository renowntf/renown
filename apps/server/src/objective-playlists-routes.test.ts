import { describe, expect, test } from "bun:test";
import { getPlaylistState, OBJECTIVE_CONTRACTS } from "@renown/game-data";

// The route harness of the surge tests: fake Mongo, mocked auth, set clock.
import {
	database,
	json,
	merc,
	request,
	setClock,
	signIn,
	sync,
	syncToken,
	useSurgeRoutes,
} from "./surges-routes-harness";

useSurgeRoutes();

const SERVER_AUTH = { headers: { authorization: `Bearer ${syncToken}` } };
// Raid and Escort turn over daily at 09:00 UTC (5 pm SGT) and pick with the
// day the window ends on. 2 Dec 2026 08:30 UTC is in the window of 2 Dec, an
// odd day (No Respawns in Raid); a day later is in the window of 3 Dec, an
// even one (No Respawns in Escort).
const ODD_DAY = Date.parse("2026-12-02T08:30:00.000Z");
const EVEN_DAY = ODD_DAY + 86_400_000;

interface ServerAnswer {
	inWindow: boolean;
	mode: string;
	modifiers: string[];
	next: { mapId: string; mode: string; popfile: string };
	objective?: string;
	playlistId: string;
	xpMultiplier: number;
}

interface SquadRun {
	runId: string;
	waves: number;
}

async function serverAnswer(path: string): Promise<ServerAnswer> {
	const response = await request(path, SERVER_AUTH);
	expect(response.status).toBe(200);
	return (await response.json()) as ServerAnswer;
}

describe("objective playlists on the API", () => {
	test("the playlist server answer carries the objective", async () => {
		setClock(ODD_DAY);
		const entries = getPlaylistState("raid", new Date(ODD_DAY)).current.entries;
		const first = entries[0];
		const raid = await serverAnswer(
			`/api/renown/playlists/raid/server?map=${first?.mapId}&popfile=${first?.popfile}`
		);
		expect(raid).toMatchObject({
			inWindow: true,
			mode: "expedition",
			objective: "raid",
			playlistId: "raid",
			xpMultiplier: 1.25,
		});
		expect(raid.modifiers).toContain("no_respawn");
		// Big Squad is a modifier of even days only.
		expect(raid.modifiers).not.toContain("big_squad");
		expect(raid.next).toMatchObject({
			mapId: entries[1]?.mapId,
			mode: "expedition",
			popfile: entries[1]?.popfile,
		});

		const escort = await serverAnswer("/api/renown/playlists/escort/server");
		expect(escort).toMatchObject({ objective: "escort", playlistId: "escort" });
		expect(escort.modifiers).not.toContain("no_respawn");

		setClock(EVEN_DAY);
		const evenEscort = await serverAnswer(
			"/api/renown/playlists/escort/server"
		);
		expect(evenEscort.modifiers).toContain("no_respawn");
		const evenRaid = await serverAnswer("/api/renown/playlists/raid/server");
		expect(evenRaid.modifiers).not.toContain("no_respawn");

		const expeditions = await serverAnswer(
			"/api/renown/playlists/expeditions/server"
		);
		expect(expeditions.objective).toBe("none");
	});

	test("Civilian and Defend the Fort go to the game server like Raid", async () => {
		setClock(ODD_DAY);
		for (const id of ["civilian", "fort"] as const) {
			const [first, second] = getPlaylistState(id, new Date(ODD_DAY)).current
				.entries;
			const answer = await serverAnswer(
				`/api/renown/playlists/${id}/server?map=${first?.mapId}&popfile=${first?.popfile}`
			);
			expect(answer).toMatchObject({
				inWindow: true,
				mode: "expedition",
				next: { mapId: second?.mapId, popfile: second?.popfile },
				objective: id,
				playlistId: id,
				xpMultiplier: 1.25,
			});
		}
	});

	test("admin can run only the new playlists", async () => {
		setClock(ODD_DAY);
		database.seed("renown_game_config", [
			{ _id: "current", enabledPlaylistIds: ["raid", "escort"] },
		]);
		const data = (await (await request("/api/renown/playlists")).json()) as {
			playlists: { playlist: { id: string; objective: string } }[];
		};
		expect(data.playlists.map((state) => state.playlist)).toMatchObject([
			{ id: "raid", objective: "raid" },
			{ id: "escort", objective: "escort" },
		]);
		expect(
			(await request("/api/renown/playlists/missions/server", SERVER_AUTH))
				.status
		).toBe(404);
	});

	test("game servers track the four team objective contracts", async () => {
		const answer = (await (
			await request(
				"/api/renown/server-config?serverId=teufort-01",
				SERVER_AUTH
			)
		).json()) as {
			contracts: {
				event: string;
				filters: Record<string, string>;
				id: string;
			}[];
		};
		for (const contract of OBJECTIVE_CONTRACTS) {
			expect(
				answer.contracts.find((row) => row.id === contract.id)
			).toMatchObject({
				event: "renown_team_objective",
				filters: contract.filters as Record<string, string>,
			});
		}
	});

	test("syncs from Raid and Escort servers and from the current plugin", async () => {
		await sync(undefined, { mode: "expedition", playlistId: "raid" });
		await sync(undefined, { mode: "expedition", playlistId: "escort" });
		await sync(undefined, { mode: "expedition", playlistId: "civilian" });
		await sync(undefined, { mode: "expedition", playlistId: "fort" });
		// The current plugin sends no objective and an older playlist id.
		await sync(undefined, { mode: "expedition", playlistId: "expeditions" });
		await sync(undefined);
	});

	test("a won Raid is a win with the squad's time, but clears no mission", async () => {
		const objectiveWin = { runId: "mvm_mannworks-1764500001", seconds: 420 };
		const report = async (playlistId: string, runId: string) => {
			await sync(undefined, {
				mode: "expedition",
				playlistId,
				run: {
					completed: false,
					ducksEarned: 0,
					durationSeconds: 600,
					missionId: "objective-win-test",
					objectiveWin,
					runId,
					stars: 0,
					wave: 1,
					waveStars: [0],
				},
			});
			return database
				.documents("renown_run_sessions")
				.find((row) => row.runId === runId);
		};
		expect(await report("raid", "session-raid")).toMatchObject({
			completed: false,
			durationSeconds: 600,
			objectiveWin,
			squadCompleted: true,
		});
		// An endless Expedition has no win, whatever its server says.
		const endless = await report("expeditions", "session-endless");
		expect(endless).toMatchObject({ completed: false, squadCompleted: false });
		expect(endless?.objectiveWin).toBeUndefined();

		expect(
			await database
				.collection("renown_run_sessions")
				.distinct("missionId", { completed: true, steamId: merc.steamId })
		).toEqual([]);
		const scopes = database
			.documents("renown_leaderboard_entries")
			.map((row) => row.scope);
		expect(scopes).not.toContain("mission");
		const { sessions } = (await (await request("/api/renown/runs")).json()) as {
			sessions: { completed: boolean; id: string }[];
		};
		const won = sessions.filter((row) => row.completed).map((row) => row.id);
		expect(won).toEqual([`session-raid-${merc.steamId}`]);
	});

	test("the squad's run is kept with a merc's own session", async () => {
		const report = async (runId: string, squadRun?: SquadRun) => {
			await sync(undefined, {
				mode: "expedition",
				playlistId: "raid",
				run: {
					completed: false,
					ducksEarned: 0,
					durationSeconds: 600,
					missionId: "squad-run-test",
					runId,
					...(squadRun ? { squadRun } : {}),
					stars: 0,
					wave: 1,
					waveStars: [0],
				},
			});
			return database
				.documents("renown_run_sessions")
				.find((row) => row.runId === runId);
		};
		const first = { runId: "mvm_mannworks-1764500001", waves: 1 };
		expect(await report("session-new", first)).toMatchObject({
			squadRun: first,
			wave: 1,
		});
		// The squad goes on: the next report of the session has its new count.
		const later = { ...first, waves: 3 };
		expect((await report("session-new", later))?.squadRun).toEqual(later);

		// A plugin from before the field (#1202).
		const old = await report("session-old");
		expect(old).toMatchObject({ runId: "session-old", wave: 1 });
		expect(old).not.toHaveProperty("squadRun");
	});

	test("the queue takes the new playlist ids", async () => {
		signIn("merc");
		for (const playlistId of ["raid", "escort", "civilian", "fort"]) {
			const response = await json("/api/renown/queue", "POST", { playlistId });
			expect(response.status).not.toBe(400);
		}
		const unknown = await json("/api/renown/queue", "POST", {
			playlistId: "deathmatch",
		});
		expect(unknown.status).toBe(400);
	});
});
