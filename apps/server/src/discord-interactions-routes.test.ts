import { describe, expect, test } from "bun:test";

import {
	ADA,
	ADA_DISCORD,
	APP_ID,
	appKey,
	BEA,
	CID_DISCORD,
	command,
	DISCORD_LINKS,
	database,
	interact,
	LINK_CODES,
	request,
	sid,
	startLink,
	testEnv,
	useDiscordRoutes,
} from "./discord-routes-harness";
import { discordKeyPair, signedHeaders } from "./test-helpers/discord-keys";
import { TEST_ORIGIN } from "./test-helpers/route-app";

// POST /api/discord/interactions: off until the app is set, Discord's
// signature checked before anything else, then the bot's handlers on the real
// data. The link page and the buttons are in discord-link-routes.test.ts.
// Example data only: the mercs, ids and countries are made up (harness).

useDiscordRoutes();

const PING = { application_id: APP_ID, id: "500000000000000009", type: 1 };
/** A link code as the /link page carries it: nonce, then signature. */
const LINK_CODE = /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{22}$/;
/** The old currency's words, which a bar balance never shows. */
const OLD_CURRENCY = /metal|refined|reclaimed|scrap/i;

interface Answer {
	data?: {
		components?: {
			components?: { custom_id?: string; label?: string; url?: string }[];
		}[];
		embeds?: {
			description?: string;
			image?: { url: string };
			fields?: { name: string; value: string }[];
			title?: string;
		}[];
		flags?: number;
	};
	type: number;
}

async function answerOf(response: Response): Promise<Answer> {
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("no-store");
	return (await response.json()) as Answer;
}

/** Every word the answer shows: titles, descriptions and fields. */
function textOf(answer: Answer): string {
	return (answer.data?.embeds ?? [])
		.flatMap((embed) => [
			embed.title ?? "",
			embed.description ?? "",
			...(embed.fields ?? []).flatMap((field) => [field.name, field.value]),
		])
		.join("\n");
}

function levelRow(n: number, value: number, name: string) {
	return {
		displayName: name,
		mapId: "global",
		mode: "global",
		scope: "career",
		steamId: sid(n),
		unit: "level",
		updatedAt: new Date(),
		value,
	};
}

/** The country each merc shows, as their Steam profile gave it. */
function shows(codes: Record<string, string>) {
	database.seed(
		"renown_player_countries",
		Object.entries(codes).map(([steamId, code]) => ({
			_id: steamId,
			country: code,
			steam: code,
			updatedAt: new Date(),
		}))
	);
}

function player(value: string) {
	return [{ name: "player", type: 3, value }];
}

describe("POST /api/discord/interactions: the door", () => {
	test("is off (404) until the app id and a valid public key are both set", async () => {
		testEnv.DISCORD_PUBLIC_KEY = undefined;
		expect((await interact(PING)).status).toBe(404);
		testEnv.DISCORD_PUBLIC_KEY = "not-a-key";
		expect((await interact(PING)).status).toBe(404);
		testEnv.DISCORD_PUBLIC_KEY = appKey.publicHex;
		testEnv.DISCORD_APPLICATION_ID = undefined;
		expect((await interact(PING)).status).toBe(404);
	});

	test("answers Discord's PING with a PONG", async () => {
		expect(await answerOf(await interact(PING))).toEqual({ type: 1 });
	});

	test("refuses (401) another key's signature, an old one, or none", async () => {
		expect(
			(await interact(PING, { key: discordKeyPair().privateKey })).status
		).toBe(401);
		expect((await interact(PING, { secondsAgo: 600 })).status).toBe(401);
		const unsigned = await request("/api/discord/interactions", {
			body: JSON.stringify(PING),
			headers: { "content-type": "application/json" },
			method: "POST",
		});
		expect(unsigned.status).toBe(401);
	});

	test("refuses (401) a body changed after Discord signed it", async () => {
		const signedBody = JSON.stringify(command("rank", ADA_DISCORD));
		const timestamp = String(Math.floor(Date.now() / 1000));
		const headers = signedHeaders(appKey.privateKey, signedBody, timestamp);
		const changed = signedBody.replace(ADA_DISCORD.id, CID_DISCORD.id);
		expect(changed).not.toBe(signedBody);
		const response = await request("/api/discord/interactions", {
			body: changed,
			headers: { "content-type": "application/json", ...headers },
			method: "POST",
		});
		expect(response.status).toBe(401);
	});

	test("refuses (400) a signed body that is not this app's interaction", async () => {
		expect((await interact({ ...PING, application_id: "999" })).status).toBe(
			400
		);
		expect((await interact({ type: 1 })).status).toBe(400);
		expect((await interact("not an interaction")).status).toBe(400);
	});
});

describe("/link and /unlink", () => {
	test("/link answers a one-time page on the site, shown to the caller only", async () => {
		const answer = await answerOf(await interact(command("link", ADA_DISCORD)));
		expect(answer.data?.flags).toBe(64);
		expect(textOf(answer)).toContain("The page alone links nothing");
		const [button, finish] = answer.data?.components?.[0]?.components ?? [];
		expect(button?.label).toBe("Open the link page");
		// The link is finished in Discord, by the caller, never on the page.
		expect(finish).toMatchObject({
			custom_id: "link:check",
			label: "Finish linking",
		});
		const url = new URL(button?.url ?? "");
		expect(`${url.origin}${url.pathname}`).toBe(
			`${TEST_ORIGIN}/account/discord`
		);
		// The code rides in the hash, so it never reaches a server log.
		expect(url.search).toBe("");
		const code = url.hash.slice(1);
		expect(code).toMatch(LINK_CODE);
		const stored = database.documents(LINK_CODES);
		expect(stored).toHaveLength(1);
		expect(stored[0]).toMatchObject({
			askedBy: null,
			discordHandle: "ada on discord",
			discordName: "Ada on Discord",
			discordUserId: ADA_DISCORD.id,
			usedAt: null,
		});
		// Only a hash of the code is stored: a database read yields no usable code.
		const [nonce = "", signature = ""] = code.split(".");
		const saved = JSON.stringify(stored);
		expect(saved).not.toContain(nonce);
		expect(saved).not.toContain(signature);
		// Nothing is linked until the caller says yes in Discord.
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
	});

	test("a newer /link drops the caller's open code, not anyone else's", async () => {
		await startLink(ADA_DISCORD);
		await startLink(ADA_DISCORD);
		await startLink(CID_DISCORD);
		const open = database.documents(LINK_CODES);
		expect(open.map((code) => code.discordUserId).sort()).toEqual([
			ADA_DISCORD.id,
			CID_DISCORD.id,
		]);
	});

	test("/link while linked asks for /unlink first; /unlink removes the link", async () => {
		database.seed(DISCORD_LINKS, [
			{
				_id: ADA_DISCORD.id,
				discordName: "Ada on Discord",
				linkedAt: new Date(),
				steamId: ADA.steamId,
			},
		]);
		const again = await answerOf(await interact(command("link", ADA_DISCORD)));
		expect(textOf(again)).toContain("Run /unlink first");
		expect(database.documents(LINK_CODES)).toHaveLength(0);

		const unlinked = await answerOf(
			await interact(command("unlink", ADA_DISCORD))
		);
		expect(unlinked.data?.flags).toBe(64);
		expect(textOf(unlinked)).toContain("no longer linked");
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);

		const twice = await answerOf(
			await interact(command("unlink", ADA_DISCORD))
		);
		expect(textOf(twice)).toContain("is not linked");
	});

	test("/unlink of one Discord user leaves another's link", async () => {
		database.seed(DISCORD_LINKS, [
			{
				_id: CID_DISCORD.id,
				discordName: "Cid",
				linkedAt: new Date(),
				steamId: BEA.steamId,
			},
		]);
		const answer = await answerOf(
			await interact(command("unlink", ADA_DISCORD))
		);
		expect(textOf(answer)).toContain("is not linked");
		expect(database.documents(DISCORD_LINKS)).toHaveLength(1);
	});
});

describe("Commands on the real data", () => {
	test("/rank with no player and no link asks for /link", async () => {
		const answer = await answerOf(await interact(command("rank", ADA_DISCORD)));
		expect(textOf(answer)).toContain("Run /link");
		expect(answer.data?.flags).toBe(64);
	});

	test("/bars reads the linked merc's own wallet, shown to them only", async () => {
		database.seed(DISCORD_LINKS, [
			{
				_id: ADA_DISCORD.id,
				discordName: "Ada on Discord",
				linkedAt: new Date(),
				steamId: ADA.steamId,
			},
		]);
		database.seed("renown_cosmetics", [
			{
				_id: ADA.steamId,
				bars: 27,
				createdAt: new Date(),
				creditCount: 0,
				credited: [],
				equipped: {},
				owned: [],
				updatedAt: new Date(),
			},
		]);
		const answer = await answerOf(await interact(command("bars", ADA_DISCORD)));
		expect(answer.data?.flags).toBe(64);
		expect(textOf(answer)).toContain("**27 Australium bars**");
		expect(textOf(answer)).not.toMatch(OLD_CURRENCY);

		const stranger = await answerOf(
			await interact(command("bars", CID_DISCORD))
		);
		expect(textOf(stranger)).toContain("run /link");
		expect(textOf(stranger)).not.toContain("27");
	});

	test("/rank of a named merc reads their place on the real career board", async () => {
		database.seed("renown_leaderboard_entries", [
			levelRow(1, 30, "Example Ada"),
			levelRow(9, 50, "Example Higher"),
		]);
		shows({ [ADA.steamId]: "SG" });
		const answer = await answerOf(
			await interact(command("rank", CID_DISCORD, player(ADA.steamId)))
		);
		const shown = textOf(answer);
		expect(answer.data?.embeds?.[0]?.title).toContain("Example Ada");
		expect(shown).toContain("Career level **30**");
		expect(answer.data?.embeds?.[0]?.image?.url).toContain(
			`/discord/card?kind=rank&steam=${ADA.steamId}&v=`
		);
	});

	test("/rank of a Steam account Renown never saw is not found", async () => {
		const answer = await answerOf(
			await interact(command("rank", CID_DISCORD, player(sid(77))))
		);
		expect(textOf(answer)).toContain("No Renown merc found");
	});

	test("/leaderboard by country shows only that country's mercs", async () => {
		database.seed("renown_leaderboard_entries", [
			levelRow(1, 30, "Example Ada"),
			levelRow(2, 40, "Example Bea"),
			levelRow(3, 20, "Example Nowhere"),
		]);
		shows({ [ADA.steamId]: "SG", [BEA.steamId]: "DE" });
		const answer = await answerOf(
			await interact(
				command("leaderboard", CID_DISCORD, [
					{ name: "board", type: 3, value: "career" },
					{ name: "country", type: 3, value: "sg" },
				])
			)
		);
		const shown = textOf(answer);
		expect(answer.data?.embeds?.[0]?.title).toContain("SG");
		expect(shown).toContain("Example Ada");
		expect(shown).not.toContain("Example Bea");
		expect(shown).not.toContain("Example Nowhere");
		expect(answer.data?.flags).toBeUndefined();
	});

	test("a country with no mercs on a board is not offered", async () => {
		database.seed("renown_leaderboard_entries", [
			levelRow(2, 40, "Example Bea"),
		]);
		shows({ [BEA.steamId]: "DE" });
		const answer = await answerOf(
			await interact(
				command("leaderboard", CID_DISCORD, [
					{ name: "board", type: 3, value: "career" },
					{ name: "country", type: 3, value: "SG" },
				])
			)
		);
		expect(textOf(answer)).toContain("No mercs from SG on this board");
		expect(answer.data?.flags).toBe(64);
	});

	test("a board kind with no rows at all is not offered (the data gate)", async () => {
		const answer = await answerOf(
			await interact(
				command("leaderboard", CID_DISCORD, [
					{ name: "board", type: 3, value: "career" },
				])
			)
		);
		expect(textOf(answer)).toContain("Nobody is on this board");
		expect(answer.data?.flags).toBe(64);
	});
});

describe("GET /api/discord/card: a card's words for the site to draw", () => {
	interface CardBody {
		lines?: string[];
		rows?: { name: string; place: number; value: string }[];
		stats?: { label: string; value: string }[];
		title: string;
	}

	async function card(query: string) {
		return await request(`/api/discord/card?${query}`);
	}

	test("a merc's rank card from the real boards, cached for five minutes", async () => {
		database.seed("renown_leaderboard_entries", [
			levelRow(1, 30, "Example Ada"),
			levelRow(9, 50, "Example Higher"),
		]);
		const response = await card(`kind=rank&steam=${ADA.steamId}`);
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("public, max-age=300");
		const body = (await response.json()) as CardBody;
		expect(body.title).toBe("Example Ada");
		expect(body.stats?.[0]).toEqual({ label: "Career level", value: "30" });
		expect(body.lines?.join(" ")).toContain("career 2nd");
	});

	test("a country's board holds only that country's mercs", async () => {
		database.seed("renown_leaderboard_entries", [
			levelRow(1, 30, "Example Ada"),
			levelRow(2, 40, "Example Bea"),
		]);
		shows({ [ADA.steamId]: "SG", [BEA.steamId]: "DE" });
		const body = (await (
			await card("kind=board&board=career&country=SG")
		).json()) as CardBody;
		expect(body.rows?.map((row) => row.name)).toEqual(["Example Ada"]);
	});

	test("no card (404) for an unknown merc, an empty board or a bad address", async () => {
		for (const query of [
			`kind=rank&steam=${sid(77)}`,
			"kind=board&board=career",
			"kind=bars&steam=76561198000000001",
			"kind=rank&steam=nobody",
		]) {
			expect((await card(query)).status).toBe(404);
		}
	});

	test("works while the bot's interactions are off", async () => {
		testEnv.DISCORD_PUBLIC_KEY = undefined;
		database.seed("renown_leaderboard_entries", [
			levelRow(1, 30, "Example Ada"),
		]);
		expect((await card(`kind=stats&steam=${ADA.steamId}`)).status).toBe(200);
	});
});
