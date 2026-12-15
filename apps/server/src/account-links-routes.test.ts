import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { COSMETIC_CATALOG, cosmeticEarnRule } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	ADA,
	BEA,
	DISCORD_LINKS,
	database,
	EMAIL_ONLY,
	fromSite,
	request,
	signIn,
	testEnv,
	useDiscordRoutes,
} from "./discord-routes-harness";

// Linked GitHub and Discord accounts: the account page's read and Unlink, the
// hand-off rows Better Auth leaves after a link, and the Contributor title
// that follows the pull requests merged into renowntf/renown. GitHub and
// Discord are a stubbed fetch here; nothing leaves the test.
// Example data only: the ids, logins and names below are made up.

useDiscordRoutes();

const db = database as unknown as Db;

const {
	BOOSTER_TITLE,
	CONTRIBUTOR_TITLE,
	GITHUB_LINKS,
	isContributor,
	settleAllLinks,
} = await import("./github/account-links-store");
const { RECHECK_PAGES, readMergedPulls } = await import(
	"./github/contributors"
);
const { checkContributors, RECHECK_EVERY_MS } = await import(
	"./github/contributor-check"
);
const { GITHUB_SYNC, MERGED_PULLS } = await import("./github/merged-pulls");

const LINKS = "/api/renown/account/links";
const WALLETS = "renown_cosmetics";
const ADA_GITHUB = { id: 9_000_001, login: "example-ada" };
const BEA_GITHUB = { id: 9_000_002, login: "example-bea" };

interface Pull {
	merged_at: string | null;
	number: number;
	user: { id: number; login: string; type: string };
}

interface GithubWorld {
	discordName: string;
	/** Every GitHub and Discord read fails with this status when set. */
	down: number | null;
	/** Closed pull requests of renowntf/renown. */
	pulls: Pull[];
	users: Record<string, string>;
}

let world: GithubWorld;
const realFetch = globalThis.fetch;
const asked: string[] = [];

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		headers: { "content-type": "application/json" },
		status,
	});
}

function stubFetch(): void {
	globalThis.fetch = (async (input: string | URL | Request) => {
		const url = new URL(String(input instanceof Request ? input.url : input));
		asked.push(`${url.host}${url.pathname}`);
		if (world.down) {
			return json({ message: "down" }, world.down);
		}
		if (url.host === "discord.com" && url.pathname === "/api/v10/users/@me") {
			return json({ global_name: world.discordName, username: "example" });
		}
		if (url.host !== "api.github.com") {
			return json({}, 404);
		}
		if (url.pathname === "/repos/renowntf/renown/pulls") {
			return json(url.searchParams.get("page") === "1" ? world.pulls : []);
		}
		const user = /^\/user\/([0-9]+)$/.exec(url.pathname);
		const login = user?.[1] ? world.users[user[1]] : undefined;
		return login ? json({ id: Number(user?.[1]), login }) : json({}, 404);
	}) as typeof fetch;
}

beforeEach(() => {
	world = {
		discordName: "Ada on Discord",
		down: null,
		pulls: [
			pull(1, ADA_GITHUB, "2026-11-01T00:00:00Z"),
			pull(2, ADA_GITHUB, "2026-11-02T00:00:00Z"),
			// Bea's pull request was closed without a merge.
			pull(3, BEA_GITHUB, null),
			pull(
				4,
				{ id: 41_898_282, login: "dependabot[bot]" },
				"2026-11-03T00:00:00Z",
				"Bot"
			),
			pull(5, { id: 9_000_051, login: "Copilot" }, "2026-11-04T00:00:00Z"),
		],
		users: {
			[String(ADA_GITHUB.id)]: ADA_GITHUB.login,
			[String(BEA_GITHUB.id)]: BEA_GITHUB.login,
		},
	};
	asked.length = 0;
	stubFetch();
	const env = testEnv as Record<string, unknown>;
	env.GITHUB_CLIENT_ID = undefined;
	env.GITHUB_CLIENT_SECRET = undefined;
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

function pull(
	number: number,
	user: { id: number; login: string },
	mergedAt: string | null,
	type = "User"
): Pull {
	return { merged_at: mergedAt, number, user: { ...user, type } };
}

const reader = () => ({ fetch: globalThis.fetch });

/** The contributor check of the hourly round, `hours` from now. */
async function check(hours = 0) {
	return await checkContributors(
		db,
		reader(),
		Date.now() + hours * 60 * 60_000
	);
}

/** The row Better Auth writes at the end of a GitHub link (or a Discord one,
 *  left from before Discord linked by the bot only). */
function handOff(
	user: { id: string },
	providerId: "discord" | "github",
	accountId: string
): void {
	// seed() replaces a collection; the Steam rows of the harness stay.
	database.seed("account", [
		...database.documents("account"),
		{
			_id: `${providerId}-${user.id}`,
			accessToken: "example-access-token",
			accountId,
			providerId,
			userId: user.id,
		},
	]);
}

function handOffs(): unknown[] {
	return database
		.documents("account")
		.filter(
			(row) => row.providerId === "github" || row.providerId === "discord"
		);
}

function wearContributor(steamId: string): void {
	database.seed(WALLETS, [
		{
			_id: steamId,
			bars: 0,
			equipped: { title: CONTRIBUTOR_TITLE },
			owned: [CONTRIBUTOR_TITLE, "title-other"],
		},
	]);
}

function walletOf(steamId: string) {
	return database.documents(WALLETS).find((row) => row._id === steamId) as
		| { equipped: Record<string, string | null>; owned: string[] }
		| undefined;
}

async function readLinks() {
	const response = await fromSite(LINKS, "GET");
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("private, no-store");
	return (await response.json()) as {
		discord: { name: string } | null;
		discordBot: boolean;
		discordInstallUrl: string | null;
		github: { contributor: boolean; login: string } | null;
		linkable: { discord: boolean; github: boolean };
		steam: boolean;
	};
}

describe("Merged pull requests of renowntf/renown", () => {
	test("counts merged ones by a person, by GitHub id; not unmerged, bots or coding agents", async () => {
		const found = await readMergedPulls(reader(), RECHECK_PAGES);
		expect(found.map((row) => [row.number, row.authorId])).toEqual([
			[1, String(ADA_GITHUB.id)],
			[2, String(ADA_GITHUB.id)],
		]);
		expect(new Set(asked)).toEqual(
			new Set(["api.github.com/repos/renowntf/renown/pulls"])
		);
	});

	test("a GitHub that does not answer throws, so no badge changes on a bad read", async () => {
		world.down = 503;
		await expect(readMergedPulls(reader(), RECHECK_PAGES)).rejects.toThrow();
	});

	test("the Contributor title is earned by the contributor rule, from no list", () => {
		const title = COSMETIC_CATALOG.find(
			(item) => item.id === CONTRIBUTOR_TITLE
		);
		expect(title?.kind).toBe("title");
		expect(title ? cosmeticEarnRule(title) : null).toEqual({
			type: "contributor",
		});
	});
});

describe("The account page's linked accounts", () => {
	test("a guest is asked to sign in", async () => {
		expect((await request(LINKS)).status).toBe(401);
	});

	test("with no OAuth secrets set, no Link can start; Discord's bot can still link", async () => {
		signIn(ADA);
		const links = await readLinks();
		expect(links).toEqual({
			discord: null,
			discordBot: true,
			// Adds the app to the merc's own Discord account, for /link.
			discordInstallUrl:
				"https://discord.com/oauth2/authorize?client_id=100000000000000001&integration_type=1&scope=applications.commands",
			github: null,
			linkable: { discord: false, github: false },
			steam: true,
		});
	});

	test("GitHub is linkable only with both its id and its secret; Discord only by the bot", async () => {
		const env = testEnv as Record<string, unknown>;
		env.GITHUB_CLIENT_ID = "Ov23example";
		signIn(ADA);
		expect((await readLinks()).linkable.github).toBe(false);
		env.GITHUB_CLIENT_SECRET = "example-github-secret-0123456789";
		expect((await readLinks()).linkable).toEqual({
			discord: false,
			github: true,
		});
	});

	test("an account without Steam has nothing to link", async () => {
		signIn(EMAIL_ONLY);
		const links = await readLinks();
		expect(links.steam).toBe(false);
		expect(links.github).toBeNull();
	});

	test("a GitHub link is kept by Steam ID with its contributor badge, and its hand-off row goes", async () => {
		await check();
		handOff(ADA, "github", String(ADA_GITHUB.id));
		signIn(ADA);
		const links = await readLinks();
		expect(links.github).toEqual({
			contributor: true,
			login: ADA_GITHUB.login,
		});
		expect(handOffs()).toEqual([]);
		expect(
			database
				.documents(GITHUB_LINKS)
				.map((row) => [row._id, row.steamId, row.contributions])
		).toEqual([[String(ADA_GITHUB.id), ADA.steamId, 2]]);
		expect(await isContributor(db, ADA.steamId)).toBe(true);
	});

	test("a GitHub account with no merged pull request is linked without the badge", async () => {
		await check();
		handOff(BEA, "github", String(BEA_GITHUB.id));
		signIn(BEA);
		expect((await readLinks()).github).toEqual({
			contributor: false,
			login: BEA_GITHUB.login,
		});
	});

	test("a Discord hand-off row left from before becomes the bot's link", async () => {
		handOff(ADA, "discord", "200000000000000009");
		signIn(ADA);
		expect((await readLinks()).discord).toEqual({ name: "Ada on Discord" });
		expect(
			database.documents(DISCORD_LINKS).map((row) => [row._id, row.steamId])
		).toEqual([["200000000000000009", ADA.steamId]]);
		expect(handOffs()).toEqual([]);
	});

	test("when GitHub does not answer, the hand-off row waits for the next try", async () => {
		world.down = 502;
		handOff(ADA, "github", String(ADA_GITHUB.id));
		signIn(ADA);
		expect((await readLinks()).github).toBeNull();
		expect(handOffs()).toHaveLength(1);
		world.down = null;
		const kept = await settleAllLinks(
			db,
			{ fetch: globalThis.fetch },
			Date.now()
		);
		expect(kept).toBe(1);
		expect(handOffs()).toEqual([]);
	});

	test("linking the same GitHub to another merc moves it and its one title", async () => {
		await check();
		handOff(ADA, "github", String(ADA_GITHUB.id));
		signIn(ADA);
		await readLinks();
		wearContributor(ADA.steamId);
		handOff(BEA, "github", String(ADA_GITHUB.id));
		signIn(BEA);
		expect((await readLinks()).github).toEqual({
			contributor: true,
			login: ADA_GITHUB.login,
		});
		expect(await isContributor(db, BEA.steamId)).toBe(true);
		expect(await isContributor(db, ADA.steamId)).toBe(false);
		signIn(ADA);
		expect((await readLinks()).github).toBeNull();
		expect(walletOf(ADA.steamId)?.owned).toEqual(["title-other"]);
		expect(walletOf(ADA.steamId)?.equipped.title).toBeNull();
	});
});

describe("Unlinking", () => {
	test("unlinking GitHub removes the link and the Contributor title, worn or not", async () => {
		handOff(ADA, "github", String(ADA_GITHUB.id));
		signIn(ADA);
		await readLinks();
		wearContributor(ADA.steamId);
		const response = await fromSite(`${LINKS}/github`, "DELETE");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ removed: true });
		expect(database.documents(GITHUB_LINKS)).toEqual([]);
		expect(walletOf(ADA.steamId)?.owned).toEqual(["title-other"]);
		expect(walletOf(ADA.steamId)?.equipped.title).toBeNull();
		expect((await readLinks()).github).toBeNull();
	});

	test("unlinking Discord removes the bot's link and the Server Booster title", async () => {
		handOff(ADA, "discord", "200000000000000009");
		signIn(ADA);
		await readLinks();
		database.seed(WALLETS, [
			{
				_id: ADA.steamId,
				bars: 0,
				equipped: { title: BOOSTER_TITLE },
				owned: [BOOSTER_TITLE, "title-other"],
			},
		]);
		expect((await fromSite(`${LINKS}/discord`, "DELETE")).status).toBe(200);
		expect(database.documents(DISCORD_LINKS)).toEqual([]);
		expect(walletOf(ADA.steamId)?.owned).toEqual(["title-other"]);
		expect(walletOf(ADA.steamId)?.equipped.title).toBeNull();
	});

	test("only the site itself, a known provider and an account with Steam may unlink", async () => {
		signIn(ADA);
		const foreign = await request(`${LINKS}/github`, {
			headers: { origin: "https://elsewhere.example" },
			method: "DELETE",
		});
		expect(foreign.status).toBe(403);
		expect((await fromSite(`${LINKS}/twitter`, "DELETE")).status).toBe(404);
		signIn(EMAIL_ONLY);
		expect((await fromSite(`${LINKS}/github`, "DELETE")).status).toBe(409);
		signIn(null);
		expect((await fromSite(`${LINKS}/github`, "DELETE")).status).toBe(401);
	});
});

describe("The scheduled contributor check", () => {
	test("the whole history is read once, then GitHub again every six hours", async () => {
		expect((await check()).read).toBe(2);
		expect(database.documents(GITHUB_SYNC)[0]?.backfilledAt).toBeInstanceOf(
			Date
		);
		asked.length = 0;
		expect((await check(1)).read).toBeNull();
		expect(asked).toEqual([]);
		expect((await check(RECHECK_EVERY_MS / 3_600_000)).read).toBe(2);
		// The same pull requests read again are kept once.
		expect(database.documents(MERGED_PULLS).map((row) => row._id)).toEqual([
			"renowntf/renown#1",
			"renowntf/renown#2",
		]);
	});

	test("a merc whose pull request is merged gets the badge and the title on the next check", async () => {
		await check();
		handOff(BEA, "github", String(BEA_GITHUB.id));
		signIn(BEA);
		expect((await readLinks()).github?.contributor).toBe(false);
		world.pulls.unshift(pull(6, BEA_GITHUB, "2026-12-03T00:00:00Z"));
		expect((await check(7)).gained).toEqual([BEA.steamId]);
		expect((await readLinks()).github?.contributor).toBe(true);
		expect(walletOf(BEA.steamId)?.owned).toContain(CONTRIBUTOR_TITLE);
	});

	test("a failed read changes nothing, and kept pull requests still count", async () => {
		await check();
		handOff(ADA, "github", String(ADA_GITHUB.id));
		signIn(ADA);
		await readLinks();
		wearContributor(ADA.steamId);
		world.down = 500;
		await expect(check(7)).rejects.toThrow();
		expect(await isContributor(db, ADA.steamId)).toBe(true);
		expect(walletOf(ADA.steamId)?.owned).toContain(CONTRIBUTOR_TITLE);
	});
});
