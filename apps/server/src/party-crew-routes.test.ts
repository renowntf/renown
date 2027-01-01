import { describe, expect, test } from "bun:test";

import {
	leader,
	request,
	second,
	signIn,
	status,
	syncToken,
	third,
	usePartyRoutes,
} from "./party-routes-harness";
import { type FakeMongoDocument } from "./test-helpers/fake-mongo";

usePartyRoutes();

describe("Staying with the crew", () => {
	async function serverReports(fields: FakeMongoDocument): Promise<Response> {
		return request("/api/renown/server-heartbeat", {
			body: JSON.stringify({
				connectAddress: "203.0.113.5:27015",
				label: "Example Missions",
				map: "mvm_example",
				maxPlayers: 6,
				missionId: "",
				mode: "rift",
				players: 4,
				playlistId: "missions",
				sequence: Date.now(),
				serverId: "teufort-01",
				status: "live",
				syncedAt: new Date().toISOString(),
				...fields,
			}),
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/json",
			},
			method: "POST",
		});
	}

	test("a merc of the last run is offered the way back to that server", async () => {
		const until = new Date(Date.now() + 300_000).toISOString();
		const reported = await serverReports({
			crewHeld: [second.steamId, third.steamId],
			crewHeldUntil: until,
		});
		expect(reported.status).toBe(202);

		signIn(second);
		expect((await status()).rejoin).toMatchObject({
			connectAddress: "203.0.113.5:27015",
			entryId: null,
			expiresAt: until,
			label: "Example Missions",
			mapId: "mvm_example",
			playlistId: "missions",
			serverId: "teufort-01",
		});
		// The plain queue answer has it too.
		const queue = await request("/api/renown/queue");
		expect(((await queue.json()) as { rejoin: unknown }).rejoin).toMatchObject({
			serverId: "teufort-01",
		});

		signIn(leader);
		expect((await status()).rejoin).toBeNull();
		// The held slots are taken for everyone else.
		expect(
			(await status()).lobby.playlists.find(
				(entry) => entry.playlistId === "missions"
			)
		).toMatchObject({ openSlots: 0 });
	});

	test("the offer goes once the merc is back or the server lets go", async () => {
		await serverReports({
			crewHeld: [second.steamId],
			crewHeldUntil: new Date(Date.now() + 300_000).toISOString(),
			sequence: 1,
		});
		await serverReports({ players: 5, sequence: 2 });
		signIn(second);
		expect((await status()).rejoin).toBeNull();
	});

	test("a full Expedition holds a slot for every merc", async () => {
		const answer = await serverReports({
			crewHeld: [
				second.steamId,
				...Array.from(
					{ length: 41 },
					(_, index) => `765611980000002${String(index).padStart(2, "0")}`
				),
			],
			crewHeldUntil: new Date(Date.now() + 300_000).toISOString(),
		});
		expect(answer.status).toBe(202);
		signIn(second);
		expect((await status()).rejoin).toMatchObject({ serverId: "teufort-01" });
	});

	test("a server cannot hold slots for long or for made-up mercs", async () => {
		await serverReports({
			crewHeld: [second.steamId],
			crewHeldUntil: new Date(Date.now() + 86_400_000).toISOString(),
		});
		signIn(second);
		const expiresAt = Date.parse((await status()).rejoin?.expiresAt ?? "");
		expect(expiresAt).toBeLessThanOrEqual(Date.now() + 900_000);

		const bad = await serverReports({
			crewHeld: ["not-a-steam-id"],
			crewHeldUntil: new Date(Date.now() + 60_000).toISOString(),
			sequence: Date.now() + 1,
		});
		expect(bad.status).toBe(403);
		const tooMany = await serverReports({
			crewHeld: Array.from(
				{ length: 65 },
				(_, index) => `765611980000002${String(index).padStart(2, "0")}`
			),
			crewHeldUntil: new Date(Date.now() + 60_000).toISOString(),
			sequence: Date.now() + 2,
		});
		expect(tooMany.status).toBe(403);
	});
});
