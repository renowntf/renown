import { describe, expect, test } from "bun:test";

import {
	database,
	EMAIL_ONLY,
	json,
	merc,
	other,
	request,
	SMISSMAS_START,
	seedWallet,
	signIn,
	siteWrite,
	useCosmeticsRoutes,
} from "./cosmetics-routes-harness";
import { readBackpackAnswer } from "./steam-backpack";

// The taunt bar, the taunts in a merc's TF2 backpack and the squad's victory
// taunts (routes/cosmetics-taunts.ts, taunt-store.ts). Example data only.

useCosmeticsRoutes();

const TAUNTS = "/api/renown/cosmetics/taunts";
const BAR = { off: ["conga"], slots: ["weapon", null, "schadenfreude"] };

interface MyTaunts {
	steamTaunts?: string[];
	tauntBar?: unknown;
}

function backpackOf(steamId: string, taunts: string[]): void {
	database.seed("renown_tf_loadouts", [
		{
			_id: steamId,
			steam: {
				classes: {},
				private: false,
				readAt: new Date(SMISSMAS_START),
				taunts,
			},
		},
	]);
}

const save = (body: unknown) => json(TAUNTS, siteWrite("PUT", body));
const mine = async () =>
	(await json<MyTaunts>("/api/renown/cosmetics/me")).data;
const victory = async (...ids: string[]) =>
	(
		await json<{ taunts: Record<string, string> }>(
			`/api/renown/cosmetics/victory?ids=${ids.join(",")}`
		)
	).data.taunts;

describe("The taunt bar", () => {
	test("takes a Steam merc's own bar, from the site", async () => {
		signIn(null);
		expect((await save(BAR)).status).toBe(401);
		signIn(EMAIL_ONLY);
		expect((await save(BAR)).status).toBe(409);
		signIn(merc);
		expect((await save({ slots: "all" })).status).toBe(400);
		const foreign = await request(TAUNTS, {
			body: JSON.stringify(BAR),
			headers: {
				"content-type": "application/json",
				origin: "https://example.com",
			},
			method: "PUT",
		});
		expect(foreign.status).toBe(403);
	});

	test("comes back as it was saved, without what is no taunt", async () => {
		signIn(merc);
		expect((await mine()).tauntBar).toBeUndefined();
		const answer = await save({
			...BAR,
			slots: ["weapon", "made-up", "schadenfreude"],
			victory: "conga",
		});
		expect(answer.status).toBe(200);
		expect((await mine()).tauntBar).toEqual({ ...BAR, victory: "conga" });
		await save(BAR);
		expect((await mine()).tauntBar).toEqual(BAR);
	});
});

describe("Taunts in the TF2 backpack", () => {
	test("are the merc's here too", async () => {
		signIn(merc);
		expect((await mine()).steamTaunts).toBeUndefined();
		backpackOf(merc.steamId, ["taunt-conga"]);
		expect((await mine()).steamTaunts).toEqual(["taunt-conga"]);
	});

	test("are read from Steam's answer, equipped or not", () => {
		const read = readBackpackAnswer(
			{
				result: {
					items: [
						{ defindex: 1118, quality: 6 },
						{ defindex: 463, equipped: [{ class: 3, slot: 11 }], quality: 6 },
						{ defindex: 205, equipped: [{ class: 3, slot: 0 }], quality: 6 },
					],
					status: 1,
				},
			},
			SMISSMAS_START
		);
		expect(read).toMatchObject({
			taunts: ["taunt-conga", "taunt-schadenfreude"],
		});
	});
});

describe("Victory taunts", () => {
	test("are answered for who chose one and has it", async () => {
		signIn(merc);
		await save({ off: [], slots: [], victory: "conga" });
		expect(await victory(merc.steamId, other.steamId)).toEqual({});
		await seedWallet(merc.steamId, ["taunt-conga"]);
		expect(await victory(merc.steamId, other.steamId)).toEqual({
			[merc.steamId]: "conga",
		});
		expect(await victory("not-an-id")).toEqual({});
	});
});
