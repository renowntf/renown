import { describe, expect, test } from "bun:test";

import {
	ADA,
	ADA_DISCORD,
	BEA,
	CID_DISCORD,
	CODE_GONE,
	command,
	DISCORD_LINKS,
	database,
	EMAIL_ONLY,
	fromSite,
	INVALID_CODE,
	interact,
	LINK_CODES,
	NO_STEAM,
	request,
	signIn,
	startLink,
	testEnv,
	useDiscordRoutes,
} from "./discord-routes-harness";
import { TEST_ORIGIN } from "./test-helpers/route-app";

// The site's half of /link: only a signed-in merc with Steam, on the site
// itself, can confirm a code, once, within its ten minutes. The bot's half is
// in discord-interactions-routes.test.ts.
// Example data only: the mercs and ids are made up (harness).

useDiscordRoutes();

const LINK = "/api/renown/discord/link";
const PREVIEW = `${LINK}/preview`;

async function errorOf(response: Response, status: number): Promise<string> {
	expect(response.status).toBe(status);
	return ((await response.json()) as { error: string }).error;
}

function confirm(code: string): Promise<Response> {
	return fromSite(LINK, "POST", { code });
}

function linkedSteamIds(): Record<string, string> {
	return Object.fromEntries(
		database
			.documents(DISCORD_LINKS)
			.map((link) => [String(link._id), String(link.steamId)])
	);
}

describe("Confirming a /link page", () => {
	test("the preview names the Discord user; confirming links them to the signed-in Steam account", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		const preview = await fromSite(PREVIEW, "POST", { code });
		expect(preview.status).toBe(200);
		expect(preview.headers.get("cache-control")).toBe("private, no-store");
		const shown = (await preview.json()) as {
			discordName: string;
			expiresAt: string;
			replaces: string | null;
		};
		expect(shown.discordName).toBe("Ada on Discord");
		expect(shown.replaces).toBeNull();
		const left = Date.parse(shown.expiresAt) - Date.now();
		expect(left).toBeGreaterThan(9 * 60_000);
		expect(left).toBeLessThanOrEqual(10 * 60_000);
		// A preview takes nothing.
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);

		const linked = await confirm(code);
		expect(linked.status).toBe(200);
		expect(
			((await linked.json()) as { link: { discordName: string } }).link
				.discordName
		).toBe("Ada on Discord");
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: ADA.steamId });

		const mine = await fromSite(LINK, "GET");
		expect(mine.status).toBe(200);
		expect(
			((await mine.json()) as { link: { discordName: string } | null }).link
				?.discordName
		).toBe("Ada on Discord");
	});

	test("after linking, the Discord user's own /rank reads their merc", async () => {
		database.seed("renown_leaderboard_entries", [
			{
				displayName: "Example Ada",
				mapId: "global",
				mode: "global",
				scope: "career",
				steamId: ADA.steamId,
				unit: "level",
				updatedAt: new Date(),
				value: 12,
			},
		]);
		const before = (await (
			await interact(command("rank", ADA_DISCORD))
		).json()) as {
			data: { embeds: { description?: string; title?: string }[] };
		};
		expect(before.data.embeds[0]?.description).toContain("Run /link");

		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect((await confirm(code)).status).toBe(200);
		const after = (await (
			await interact(command("rank", ADA_DISCORD))
		).json()) as {
			data: { embeds: { title?: string }[] };
		};
		expect(after.data.embeds[0]?.title).toContain("Example Ada");
	});

	test("a code links once: a replay is refused (410) and changes nothing", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect((await confirm(code)).status).toBe(200);
		expect(await errorOf(await confirm(code), 410)).toBe(CODE_GONE);
		expect(await errorOf(await fromSite(PREVIEW, "POST", { code }), 410)).toBe(
			CODE_GONE
		);
		// Not by another merc either: the code is spent.
		signIn(BEA);
		expect(await errorOf(await confirm(code), 410)).toBe(CODE_GONE);
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: ADA.steamId });
	});

	test("two confirms of one code at once: one links, the other is refused (410)", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		const answers = await Promise.all([
			confirm(code),
			confirm(code),
			confirm(code),
		]);
		expect(answers.map((answer) => answer.status).sort()).toEqual([
			200, 410, 410,
		]);
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: ADA.steamId });
	});

	test("an ended code is refused (410)", async () => {
		const code = await startLink(ADA_DISCORD);
		await database
			.collection(LINK_CODES)
			.updateOne(
				{ discordUserId: ADA_DISCORD.id },
				{ $set: { expiresAt: new Date(Date.now() - 1000) } }
			);
		signIn(ADA);
		expect(await errorOf(await fromSite(PREVIEW, "POST", { code }), 410)).toBe(
			CODE_GONE
		);
		expect(await errorOf(await confirm(code), 410)).toBe(CODE_GONE);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
	});

	test("only the newest /link page works", async () => {
		const first = await startLink(ADA_DISCORD);
		const second = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect(await errorOf(await confirm(first), 410)).toBe(CODE_GONE);
		expect((await confirm(second)).status).toBe(200);
	});

	test("a code this API did not sign is refused (400) before any read", async () => {
		const code = await startLink(ADA_DISCORD);
		const [nonce = "", signature = ""] = code.split(".");
		const flipped = `${nonce}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
		signIn(ADA);
		const forgeries = [
			flipped,
			`${"A".repeat(22)}.${"A".repeat(22)}`,
			nonce,
			"",
			`${code}x`,
		];
		const errors = await Promise.all(
			forgeries.map(async (forged) => errorOf(await confirm(forged), 400))
		);
		expect(errors).toEqual(forgeries.map(() => INVALID_CODE));
		expect(await errorOf(await fromSite(LINK, "POST", { code: 12 }), 400)).toBe(
			INVALID_CODE
		);
		expect(
			await errorOf(
				await fromSite(LINK, "POST", { code, steamId: BEA.steamId }),
				400
			)
		).toBe(INVALID_CODE);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
		// The real code still works after the refusals.
		expect((await confirm(code)).status).toBe(200);
	});

	test("a guest gets 401 and an account without Steam 409", async () => {
		const code = await startLink(ADA_DISCORD);
		expect((await confirm(code)).status).toBe(401);
		expect((await fromSite(PREVIEW, "POST", { code })).status).toBe(401);
		expect((await fromSite(LINK, "GET")).status).toBe(401);
		signIn(EMAIL_ONLY);
		expect(await errorOf(await confirm(code), 409)).toBe(NO_STEAM);
		expect(await errorOf(await fromSite(LINK, "DELETE"), 409)).toBe(NO_STEAM);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
	});

	test("a write from another site is refused (403)", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		const foreign = (method: "DELETE" | "POST", path: string, body?: unknown) =>
			request(path, {
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
				headers: {
					"content-type": "application/json",
					origin: "https://example.com",
				},
				method,
			});
		expect((await foreign("POST", LINK, { code })).status).toBe(403);
		expect((await foreign("POST", PREVIEW, { code })).status).toBe(403);
		expect((await foreign("DELETE", LINK)).status).toBe(403);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
		expect((await confirm(code)).status).toBe(200);
	});

	test("a request that is not JSON is refused (415), and an oversized one (413)", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		const plain = await request(LINK, {
			body: code,
			headers: { "content-type": "text/plain", origin: TEST_ORIGIN },
			method: "POST",
		});
		expect(plain.status).toBe(415);
		expect(
			(await fromSite(LINK, "POST", { code: "x".repeat(2000) })).status
		).toBe(413);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
	});

	test("linking a Steam account to a new Discord user moves it, and the preview says so", async () => {
		signIn(ADA);
		expect((await confirm(await startLink(ADA_DISCORD))).status).toBe(200);
		const code = await startLink(CID_DISCORD);
		const preview = (await (
			await fromSite(PREVIEW, "POST", { code })
		).json()) as {
			discordName: string;
			replaces: string | null;
		};
		expect(preview).toMatchObject({
			discordName: "Cid on Discord",
			replaces: "Ada on Discord",
		});
		expect((await confirm(code)).status).toBe(200);
		expect(linkedSteamIds()).toEqual({ [CID_DISCORD.id]: ADA.steamId });
	});

	test("after /unlink, the Discord user's next page can link another Steam account", async () => {
		signIn(ADA);
		expect((await confirm(await startLink(ADA_DISCORD))).status).toBe(200);
		// Ada unlinks in Discord, then Bea confirms Ada's next page.
		await interact(command("unlink", ADA_DISCORD));
		const code = await startLink(ADA_DISCORD);
		signIn(BEA);
		expect((await confirm(code)).status).toBe(200);
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: BEA.steamId });
	});
});

describe("The site's own link", () => {
	test("GET answers null with no link; DELETE removes only the signed-in merc's link", async () => {
		signIn(ADA);
		expect(await (await fromSite(LINK, "GET")).json()).toEqual({ link: null });
		expect((await confirm(await startLink(ADA_DISCORD))).status).toBe(200);
		signIn(BEA);
		expect((await confirm(await startLink(CID_DISCORD))).status).toBe(200);

		const removed = await fromSite(LINK, "DELETE");
		expect(removed.status).toBe(200);
		expect(await removed.json()).toEqual({ removed: true });
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: ADA.steamId });
		expect(await (await fromSite(LINK, "DELETE")).json()).toEqual({
			removed: false,
		});
		expect(await (await fromSite(LINK, "GET")).json()).toEqual({ link: null });
	});

	test("a bare GET (no cookie, no origin, as the site page's gate asks) is 401 while on, 404 while off", async () => {
		expect((await request(LINK)).status).toBe(401);
		testEnv.DISCORD_APPLICATION_ID = undefined;
		expect((await request(LINK)).status).toBe(404);
	});

	test("every link route is off (404) while the bot is", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		testEnv.DISCORD_PUBLIC_KEY = undefined;
		expect((await fromSite(LINK, "GET")).status).toBe(404);
		expect((await fromSite(LINK, "DELETE")).status).toBe(404);
		expect((await fromSite(PREVIEW, "POST", { code })).status).toBe(404);
		expect((await confirm(code)).status).toBe(404);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
	});
});
