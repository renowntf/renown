import { describe, expect, test } from "bun:test";
import type { PartyStatus } from "@renown/game-data";

import {
	ada,
	ben,
	clock,
	post,
	signIn,
	status,
	sync,
	tick,
	useSquadRoutes,
} from "./squad-routes-harness";

// The class a merc shows as: picked on the site or reported by a game
// server, whichever is newer.

useSquadRoutes();

describe("The class a merc shows as in the party and the lobby", () => {
	test("a merc with no class yet shows none, alone or in a party", async () => {
		signIn(ada);
		expect((await status()).me.playerClass).toBeNull();
		const created = await post("/create");
		expect(created.data.party?.members[0]?.playerClass).toBeNull();
	});

	test("a merc picks a class on the site, also before they are in a party", async () => {
		signIn(ada);
		const picked = await post("/class", { playerClass: "medic" });
		expect(picked.response.status).toBe(200);
		expect(picked.response.headers.get("cache-control")).toContain("no-store");
		expect(picked.data.me.playerClass).toBe("medic");
		expect(picked.data.party).toBeNull();
		expect((await status()).me.playerClass).toBe("medic");
	});

	test("only a real TF2 class is taken, and only from a signed-in merc", async () => {
		expect(
			(await post("/class", { playerClass: "medic" })).response.status
		).toBe(401);
		signIn(ada);
		for (const body of [
			{ playerClass: "civilian" },
			{ playerClass: "Medic" },
			{ playerClass: "" },
			{},
			{ extra: true, playerClass: "medic" },
		]) {
			expect((await post("/class", body)).response.status).toBe(400);
		}
		expect((await status()).me.playerClass).toBeNull();
	});

	test("party members see each other's class, and nobody can set another's", async () => {
		signIn(ada);
		const code = (await post("/create")).data.party?.code ?? "";
		await post("/class", { playerClass: "heavy" });
		signIn(ben);
		expect((await post("/join", { code })).response.status).toBe(200);
		const mine = await post("/class", { playerClass: "medic" });
		const classes = (party: PartyStatus) =>
			Object.fromEntries(
				(party.party?.members ?? []).map((member) => [
					member.steamId,
					member.playerClass,
				])
			);
		expect(classes(mine.data)).toEqual({
			[ada.steamId]: "heavy",
			[ben.steamId]: "medic",
		});
		// The pick is the caller's own: a Steam ID in the body is refused.
		expect(
			(await post("/class", { playerClass: "spy", steamId: ada.steamId }))
				.response.status
		).toBe(400);
		signIn(ada);
		const seen = await status();
		expect(classes(seen)).toEqual({
			[ada.steamId]: "heavy",
			[ben.steamId]: "medic",
		});
		expect(seen.me.playerClass).toBe("heavy");
	});

	test("the class a game server reports shows without a pick", async () => {
		expect((await sync(ada, { playerClass: "engineer" })).status).toBe(202);
		signIn(ada);
		expect((await status()).me.playerClass).toBe("engineer");
	});

	test("the newer of the pick and the class played wins", async () => {
		signIn(ada);
		await post("/class", { playerClass: "scout" });
		// They then play a match as Pyro.
		expect((await sync(ada, { playerClass: "pyro" })).status).toBe(202);
		expect((await status()).me.playerClass).toBe("pyro");
		// Back on the site they pick Sniper for the next one.
		tick();
		await post("/class", { playerClass: "sniper" });
		expect((await status()).me.playerClass).toBe("sniper");
	});

	test("a sync with no class, or an older one, leaves the class in place", async () => {
		expect((await sync(ada, { playerClass: "demoman" })).status).toBe(202);
		const reportedAt = clock;
		// In spectator the plugin sends no class.
		expect((await sync(ada)).status).toBe(202);
		// Another game server reports late what it saw before.
		expect(
			(
				await sync(
					ada,
					{ playerClass: "spy", serverId: "expeditions-01" },
					reportedAt - 30_000
				)
			).status
		).toBe(202);
		signIn(ada);
		expect((await status()).me.playerClass).toBe("demoman");
	});

	test("a class that is not one of the nine fails the whole sync", async () => {
		const response = await sync(ada, {
			playerClass: "civilian" as never,
		});
		expect(response.status).toBe(400);
	});
});
