import { describe, expect, test } from "bun:test";
import {
	LINK_CHECK,
	LINK_NO,
	LINK_YES,
	NO_PAGE,
	NOT_ASKED,
	NOT_YOURS,
} from "discord/link-handlers";

import {
	ADA,
	ADA_DISCORD,
	askLink,
	BEA,
	CID_DISCORD,
	CODE_GONE,
	CODE_TAKEN,
	command,
	DISCORD_LINKS,
	database,
	EMAIL_ONLY,
	fromSite,
	INVALID_CODE,
	interact,
	LINK_CODES,
	linkBoth,
	NO_STEAM,
	press,
	request,
	signIn,
	startLink,
	testEnv,
	useDiscordRoutes,
} from "./discord-routes-harness";
import { TEST_ORIGIN } from "./test-helpers/route-app";

// The whole of /link, both halves on the real routes. On the site's page a
// signed-in merc with Steam presses Link, which only records who asked. The
// link is made in Discord, when the Discord user who ran /link is shown that
// Steam account and says yes. So a page that reaches someone else links
// nothing by itself. The /link answer is in
// discord-interactions-routes.test.ts.
// Example data only: the mercs and ids are made up (harness).

useDiscordRoutes();

const LINK = "/api/renown/discord/link";
const PREVIEW = `${LINK}/preview`;
const UPDATE = 7;
const PRIVATE = 64;

interface Pressed {
	data?: {
		components?: { components?: { custom_id?: string }[] }[];
		embeds?: { description?: string; title?: string }[];
		flags?: number;
	};
	type: number;
}

async function errorOf(response: Response, status: number): Promise<string> {
	expect(response.status).toBe(status);
	return ((await response.json()) as { error: string }).error;
}

/** A button press under /link, and the bot's answer. */
async function pressed(
	customId: string,
	user = ADA_DISCORD,
	owner: { id: string } = user
): Promise<Pressed> {
	const response = await interact(press(customId, user, owner));
	expect(response.status).toBe(200);
	return (await response.json()) as Pressed;
}

function yes(merc: { steamId: string }): string {
	return `${LINK_YES}${merc.steamId}`;
}

function wordsOf(answer: Pressed): string {
	return (answer.data?.embeds ?? [])
		.map((embed) => `${embed.title ?? ""} ${embed.description ?? ""}`)
		.join(" ");
}

/** A refusal: a new message only the presser sees, with these words. */
function expectRefused(answer: Pressed, words: string): void {
	expect(answer.type).toBe(4);
	expect(answer.data?.flags).toBe(PRIVATE);
	expect(wordsOf(answer)).toContain(words);
}

function linkedSteamIds(): Record<string, string> {
	return Object.fromEntries(
		database
			.documents(DISCORD_LINKS)
			.map((link) => [String(link._id), String(link.steamId)])
	);
}

describe("Linking through a /link page", () => {
	test("the page names the Discord user and only asks; the Discord user's yes makes the link", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		const preview = await fromSite(PREVIEW, "POST", { code });
		expect(preview.status).toBe(200);
		expect(preview.headers.get("cache-control")).toBe("private, no-store");
		const shown = (await preview.json()) as {
			askedByYou: boolean;
			discordHandle: string | null;
			discordName: string;
			expiresAt: string;
			replaces: string | null;
		};
		expect(shown).toMatchObject({
			askedByYou: false,
			discordHandle: "ada on discord",
			discordName: "Ada on Discord",
			replaces: null,
		});
		const left = Date.parse(shown.expiresAt) - Date.now();
		expect(left).toBeGreaterThan(9 * 60_000);
		expect(left).toBeLessThanOrEqual(10 * 60_000);

		// Link on the page: recorded, nothing linked.
		const asked = await askLink(code);
		expect(asked.status).toBe(200);
		expect(asked.headers.get("cache-control")).toBe("private, no-store");
		expect(await asked.json()).toMatchObject({
			askedByYou: true,
			discordName: "Ada on Discord",
		});
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
		expect(await (await fromSite(LINK, "GET")).json()).toEqual({ link: null });

		// In Discord: the Steam account that asked, then yes.
		const check = await pressed(LINK_CHECK);
		expect(check.type).toBe(UPDATE);
		expect(wordsOf(check)).toContain("Example Ada");
		expect(wordsOf(check)).toContain(ADA.steamId);
		expect(
			check.data?.components?.[0]?.components?.map((button) => button.custom_id)
		).toEqual([yes(ADA), LINK_NO]);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);

		const done = await pressed(yes(ADA));
		expect(done.type).toBe(UPDATE);
		expect(done.data?.components).toEqual([]);
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: ADA.steamId });
		expect(await (await fromSite(LINK, "GET")).json()).toMatchObject({
			link: { discordHandle: "ada on discord", discordName: "Ada on Discord" },
		});
	});

	test("a page that reaches someone else links nothing: the Discord user sees who asked and says no", async () => {
		const code = await startLink(ADA_DISCORD);
		// Bea got hold of Ada's page and pressed Link with her own Steam account.
		signIn(BEA);
		expect((await askLink(code)).status).toBe(200);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);

		const check = await pressed(LINK_CHECK);
		expect(wordsOf(check)).toContain("Example Bea");
		expect(wordsOf(check)).toContain(BEA.steamId);
		const no = await pressed(LINK_NO);
		expect(no.type).toBe(UPDATE);
		expect(no.data?.components).toEqual([]);

		// The page is dead for everyone, and a late yes does nothing.
		expect(database.documents(LINK_CODES)).toHaveLength(0);
		expect(await errorOf(await askLink(code), 410)).toBe(CODE_GONE);
		expectRefused(await pressed(yes(BEA)), NO_PAGE);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
	});

	test("only the Discord user who ran /link can finish it", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect((await askLink(code)).status).toBe(200);
		// Cid presses the buttons on Ada's message.
		expectRefused(await pressed(yes(ADA), CID_DISCORD, ADA_DISCORD), NOT_YOURS);
		expectRefused(await pressed(LINK_NO, CID_DISCORD, ADA_DISCORD), NOT_YOURS);
		// Cid sends the press as if the message were his own: he has no page.
		expectRefused(await pressed(yes(ADA), CID_DISCORD), NO_PAGE);
		// With a page of his own that nobody asked on, still nothing.
		await startLink(CID_DISCORD);
		expectRefused(await pressed(yes(ADA), CID_DISCORD), NO_PAGE);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
		// Ada's page was not harmed by any of it.
		expect((await pressed(yes(ADA))).type).toBe(UPDATE);
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: ADA.steamId });
	});

	test("a yes links only the Steam account that pressed Link", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect((await askLink(code)).status).toBe(200);
		for (const id of [yes(BEA), LINK_YES, `${LINK_YES}1`, "link:other"]) {
			const answer = await pressed(id);
			expect(answer.type).toBe(4);
			expect(answer.data?.flags).toBe(PRIVATE);
		}
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
		expect((await pressed(yes(ADA))).type).toBe(UPDATE);
	});

	test("the first Steam account to press Link keeps the page; another is refused (410)", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect((await askLink(code)).status).toBe(200);
		signIn(BEA);
		expect(await errorOf(await askLink(code), 410)).toBe(CODE_TAKEN);
		expect(await errorOf(await fromSite(PREVIEW, "POST", { code }), 410)).toBe(
			CODE_TAKEN
		);
		// The same account may press again, and a reload still shows its page.
		signIn(ADA);
		expect((await askLink(code)).status).toBe(200);
		expect(
			await (await fromSite(PREVIEW, "POST", { code })).json()
		).toMatchObject({ askedByYou: true });
		expect(database.documents(LINK_CODES)[0]).toMatchObject({
			askedBy: ADA.steamId,
			askedName: "Example Ada",
			usedAt: null,
		});
		expect(wordsOf(await pressed(LINK_CHECK))).toContain(ADA.steamId);
	});

	test("Finish linking before anyone pressed Link, or with no page, says so and links nothing", async () => {
		expectRefused(await pressed(LINK_CHECK), NO_PAGE);
		await startLink(ADA_DISCORD);
		expectRefused(await pressed(LINK_CHECK), NOT_ASKED);
		expectRefused(await pressed(yes(ADA)), NO_PAGE);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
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

		await linkBoth(ADA_DISCORD, ADA);
		const after = (await (
			await interact(command("rank", ADA_DISCORD))
		).json()) as {
			data: { embeds: { title?: string }[] };
		};
		expect(after.data.embeds[0]?.title).toContain("Example Ada");
	});

	test("a code links once: a second yes and a replay of the page are refused", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect((await askLink(code)).status).toBe(200);
		expect((await pressed(yes(ADA))).type).toBe(UPDATE);
		expectRefused(await pressed(yes(ADA)), NO_PAGE);
		expectRefused(await pressed(LINK_CHECK), NO_PAGE);
		expect(await errorOf(await askLink(code), 410)).toBe(CODE_GONE);
		expect(await errorOf(await fromSite(PREVIEW, "POST", { code }), 410)).toBe(
			CODE_GONE
		);
		// Not by another merc either: the code is spent.
		signIn(BEA);
		expect(await errorOf(await askLink(code), 410)).toBe(CODE_GONE);
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: ADA.steamId });
	});

	test("three yes presses at once: one links, the others are refused", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect((await askLink(code)).status).toBe(200);
		const answers = await Promise.all([
			pressed(yes(ADA)),
			pressed(yes(ADA)),
			pressed(yes(ADA)),
		]);
		expect(answers.map((answer) => answer.type).sort()).toEqual([4, 4, UPDATE]);
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: ADA.steamId });
	});

	test("an ended code is refused (410), on the page and in Discord", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect((await askLink(code)).status).toBe(200);
		await database
			.collection(LINK_CODES)
			.updateOne(
				{ discordUserId: ADA_DISCORD.id },
				{ $set: { expiresAt: new Date(Date.now() - 1000) } }
			);
		expect(await errorOf(await fromSite(PREVIEW, "POST", { code }), 410)).toBe(
			CODE_GONE
		);
		expect(await errorOf(await askLink(code), 410)).toBe(CODE_GONE);
		expectRefused(await pressed(LINK_CHECK), NO_PAGE);
		expectRefused(await pressed(yes(ADA)), NO_PAGE);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
	});

	test("only the newest /link page works", async () => {
		const first = await startLink(ADA_DISCORD);
		const second = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect(await errorOf(await askLink(first), 410)).toBe(CODE_GONE);
		expect((await askLink(second)).status).toBe(200);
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
			forgeries.map(async (forged) => errorOf(await askLink(forged), 400))
		);
		expect(errors).toEqual(forgeries.map(() => INVALID_CODE));
		expect(await errorOf(await fromSite(LINK, "POST", { code: 12 }), 400)).toBe(
			INVALID_CODE
		);
		// A typed Steam ID is never taken: the request is refused whole.
		expect(
			await errorOf(
				await fromSite(LINK, "POST", { code, steamId: BEA.steamId }),
				400
			)
		).toBe(INVALID_CODE);
		expect(database.documents(LINK_CODES)[0]).toMatchObject({ askedBy: null });
		// The real code still works after the refusals.
		expect((await askLink(code)).status).toBe(200);
	});

	test("a guest gets 401 and an account without Steam 409", async () => {
		const code = await startLink(ADA_DISCORD);
		expect((await askLink(code)).status).toBe(401);
		expect((await fromSite(PREVIEW, "POST", { code })).status).toBe(401);
		expect((await fromSite(LINK, "GET")).status).toBe(401);
		signIn(EMAIL_ONLY);
		expect(await errorOf(await askLink(code), 409)).toBe(NO_STEAM);
		expect(await errorOf(await fromSite(LINK, "DELETE"), 409)).toBe(NO_STEAM);
		expect(database.documents(LINK_CODES)[0]).toMatchObject({ askedBy: null });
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
		expect(database.documents(LINK_CODES)[0]).toMatchObject({ askedBy: null });
		expect((await askLink(code)).status).toBe(200);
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
		expect(database.documents(LINK_CODES)[0]).toMatchObject({ askedBy: null });
	});

	test("linking a Steam account to a new Discord user moves it, and the page says so", async () => {
		await linkBoth(ADA_DISCORD, ADA);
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
		expect(await (await askLink(code)).json()).toMatchObject({
			replaces: "Ada on Discord",
		});
		// Until Cid says yes the old link stands.
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: ADA.steamId });
		expect((await pressed(yes(ADA), CID_DISCORD)).type).toBe(UPDATE);
		expect(linkedSteamIds()).toEqual({ [CID_DISCORD.id]: ADA.steamId });
	});

	test("after /unlink, the Discord user's next page can link another Steam account", async () => {
		await linkBoth(ADA_DISCORD, ADA);
		await interact(command("unlink", ADA_DISCORD));
		await linkBoth(ADA_DISCORD, BEA);
		expect(linkedSteamIds()).toEqual({ [ADA_DISCORD.id]: BEA.steamId });
	});
});

describe("The site's own link", () => {
	test("GET answers null with no link; DELETE removes only the signed-in merc's link", async () => {
		signIn(ADA);
		expect(await (await fromSite(LINK, "GET")).json()).toEqual({ link: null });
		await linkBoth(ADA_DISCORD, ADA);
		await linkBoth(CID_DISCORD, BEA);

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

	test("every link route and button is off (404) while the bot is", async () => {
		const code = await startLink(ADA_DISCORD);
		signIn(ADA);
		expect((await askLink(code)).status).toBe(200);
		testEnv.DISCORD_PUBLIC_KEY = undefined;
		expect((await fromSite(LINK, "GET")).status).toBe(404);
		expect((await fromSite(LINK, "DELETE")).status).toBe(404);
		expect((await fromSite(PREVIEW, "POST", { code })).status).toBe(404);
		expect((await askLink(code)).status).toBe(404);
		expect((await interact(press(yes(ADA), ADA_DISCORD))).status).toBe(404);
		expect(database.documents(DISCORD_LINKS)).toHaveLength(0);
	});
});
