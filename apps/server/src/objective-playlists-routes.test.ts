import { describe, expect, test } from "bun:test";
import { getPlaylistState, OBJECTIVE_CONTRACTS } from "@renown/game-data";

// The route harness of the surge tests: fake Mongo, mocked auth, set clock.
import {
	database,
	json,
	request,
	setClock,
	signIn,
	sync,
	syncToken,
	useSurgeRoutes,
} from "./surges-routes-harness";

useSurgeRoutes();

const SERVER_AUTH = { headers: { authorization: `Bearer ${syncToken}` } };
// Wednesday 2 Dec 2026 and a week later. Raid and Escort rotate weekly from
// Tuesday: 2 Dec 2026 is in rotation week 2969, an odd week (No Respawns in
// Raid), and 9 Dec in week 2970, an even one (No Respawns in Escort).
const ODD_WEEK = Date.parse("2026-12-02T10:30:00.000Z");
const EVEN_WEEK = ODD_WEEK + 7 * 86_400_000;

interface ServerAnswer {
	inWindow: boolean;
	mode: string;
	modifiers: string[];
	next: { mapId: string; mode: string; popfile: string };
	objective?: string;
	playlistId: string;
	xpMultiplier: number;
}

async function serverAnswer(path: string): Promise<ServerAnswer> {
	const response = await request(path, SERVER_AUTH);
	expect(response.status).toBe(200);
	return (await response.json()) as ServerAnswer;
}

describe("Raid and Escort on the API", () => {
	test("the playlist server answer carries the objective", async () => {
		setClock(ODD_WEEK);
		const entries = getPlaylistState("raid", new Date(ODD_WEEK)).current
			.entries;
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
		// Big Squad is a modifier of even weeks only.
		expect(raid.modifiers).not.toContain("big_squad");
		expect(raid.next).toMatchObject({
			mapId: entries[1]?.mapId,
			mode: "expedition",
			popfile: entries[1]?.popfile,
		});

		const escort = await serverAnswer("/api/renown/playlists/escort/server");
		expect(escort).toMatchObject({ objective: "escort", playlistId: "escort" });
		expect(escort.modifiers).not.toContain("no_respawn");

		setClock(EVEN_WEEK);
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

	test("admin can run only the new playlists", async () => {
		setClock(ODD_WEEK);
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
		// The current plugin sends no objective and an older playlist id.
		await sync(undefined, { mode: "expedition", playlistId: "expeditions" });
		await sync(undefined);
	});

	test("the queue takes the new playlist ids", async () => {
		signIn("merc");
		for (const playlistId of ["raid", "escort"]) {
			const response = await json("/api/renown/queue", "POST", { playlistId });
			expect(response.status).not.toBe(400);
		}
		const unknown = await json("/api/renown/queue", "POST", {
			playlistId: "deathmatch",
		});
		expect(unknown.status).toBe(400);
	});
});
