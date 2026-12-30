import { describe, expect, test } from "bun:test";
import { CUSTOM_TITLE_ID } from "@renown/game-data";

import {
	clock,
	database,
	equip,
	json,
	type MeAnswer,
	merc,
	other,
	player,
	players,
	request,
	seedWallet,
	signIn,
	siteWrite,
	useCosmeticsRoutes,
	wallet,
} from "./cosmetics-routes-harness";

useCosmeticsRoutes();

// The title a merc writes themself (#282): saved, worn at once, and in every
// answer that shows a look. The words are made up.

const PATH = "/api/renown/cosmetics/title-text";
const WORDS = "Robot Repairman";

async function write(text: unknown) {
	return await json<MeAnswer>(PATH, siteWrite("PUT", { text }));
}

function muteMerc(until: Date | null): void {
	database.seed("renown_chat_mutes", [
		{
			_id: merc.steamId,
			at: new Date(clock),
			by: { id: "example-mod", name: "Example Mod" },
			byRole: "mod",
			name: merc.name,
			reason: "Example reason",
			until,
		},
	]);
}

describe("writing a custom title", () => {
	test("the words are kept, worn, and in every public look", async () => {
		await seedWallet(merc.steamId, [CUSTOM_TITLE_ID]);
		signIn(merc);
		const saved = await write(`  ${WORDS.replace(" ", "   ")} `);
		expect(saved.status).toBe(200);
		expect(saved.data.titleText).toBe(WORDS);
		expect(saved.data.equipped).toEqual({
			title: CUSTOM_TITLE_ID,
			titleText: WORDS,
		});

		const look = { title: CUSTOM_TITLE_ID, titleText: WORDS };
		expect((await player()).equipped).toEqual(look);
		expect((await players([merc.steamId]))[merc.steamId]).toEqual(look);
	});

	test("taken off, the words are kept but not shown", async () => {
		await seedWallet(merc.steamId, [CUSTOM_TITLE_ID]);
		signIn(merc);
		await write(WORDS);
		const off = await equip("title", null);
		expect(off.data.titleText).toBe(WORDS);
		expect((await player()).equipped).toEqual({});

		expect((await equip("title", CUSTOM_TITLE_ID)).status).toBe(200);
		expect((await player()).equipped.titleText).toBe(WORDS);
	});

	test("refused words change nothing and say why", async () => {
		await seedWallet(merc.steamId, [CUSTOM_TITLE_ID]);
		signIn(merc);
		await write(WORDS);
		for (const text of [
			"x",
			"fuck robots",
			"Server Admin",
			"Tank Buster",
			"renown.tf",
			"<b>Bold</b>",
			"A title with far too many letters",
		]) {
			const refused = await write(text);
			expect(`${text}: ${refused.status}`).toBe(`${text}: 400`);
			expect(refused.data.error).toBeTruthy();
		}
		expect((await write(7)).status).toBe(400);
		expect((await player()).equipped.titleText).toBe(WORDS);
	});

	test("without the item there is nothing to write on", async () => {
		await seedWallet(merc.steamId, []);
		signIn(merc);
		expect((await write(WORDS)).status).toBe(403);
		expect((await player()).equipped).toEqual({});
	});

	test("it cannot be put on before it has words", async () => {
		await seedWallet(merc.steamId, [CUSTOM_TITLE_ID]);
		signIn(merc);
		const refused = await equip("title", CUSTOM_TITLE_ID);
		expect(refused.status).toBe(409);
		expect(refused.data.error).toContain("Write your title");
	});

	test("words that no longer pass are not shown", async () => {
		await seedWallet(merc.steamId, [CUSTOM_TITLE_ID], {
			equipped: { title: CUSTOM_TITLE_ID },
			titleText: "Server Admin",
		});
		signIn(merc);
		expect((await player()).equipped).toEqual({});
	});

	test("the words do not go with the item in a trade", async () => {
		await seedWallet(merc.steamId, [], {
			equipped: { title: CUSTOM_TITLE_ID },
			titleText: WORDS,
		});
		expect((await player()).equipped).toEqual({});
		await seedWallet(other.steamId, [CUSTOM_TITLE_ID]);
		signIn(other);
		const mine = await equip("title", CUSTOM_TITLE_ID);
		expect(mine.status).toBe(409);
	});
});

describe("who may write one", () => {
	test("a merc muted in chat may not, until the mute is over", async () => {
		await seedWallet(merc.steamId, [CUSTOM_TITLE_ID]);
		signIn(merc);
		muteMerc(new Date(clock + 60_000));
		const refused = await write(WORDS);
		expect(refused.status).toBe(403);
		expect(refused.data.error).toContain("muted");
		expect(wallet()?.titleText).toBeUndefined();

		await database
			.collection("renown_chat_mutes")
			.deleteOne({ _id: merc.steamId });
		muteMerc(new Date(clock - 60_000));
		expect((await write(WORDS)).status).toBe(200);
	});

	test("signed out, or from another site, it is refused", async () => {
		await seedWallet(merc.steamId, [CUSTOM_TITLE_ID]);
		signIn(null);
		expect((await write(WORDS)).status).toBe(401);
		signIn(merc);
		const elsewhere = await request(PATH, {
			body: JSON.stringify({ text: WORDS }),
			headers: {
				"content-type": "application/json",
				origin: "https://example.com",
			},
			method: "PUT",
		});
		expect(elsewhere.status).toBe(403);
		expect(wallet()?.titleText).toBeUndefined();
	});
});
