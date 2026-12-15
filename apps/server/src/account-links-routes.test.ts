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
// that follows GitHub's contributors of the renowntf org. GitHub and Discord
// are a stubbed fetch here; nothing leaves the test.
// Example data only: the ids, logins and names below are made up.

useDiscordRoutes();

const db = database as unknown as Db;

const {
	BOOSTER_TITLE,
	CONTRIBUTOR_TITLE,
	GITHUB_LINKS,
	isContributor,
	settleAllLinks,
	syncContributors,
} = await import("./github/account-links-store");
const { forgetOrgContributors, readOrgContributors } = await import(
	"./github/contributors"
);

const LINKS = "/api/renown/account/links";
const WALLETS = "renown_cosmetics";
const ADA_GITHUB = { id: 9_000_001, login: "example-ada" };
const BEA_GITHUB = { id: 9_000_002, login: "example-bea" };

interface GithubWorld {
	/** Contributors per repo name; a repo missing here answers 204 (empty). */
	contributors: Record<
		string,
		{ contributions: number; id: number; type: string }[]
	>;
	discordName: string;
	/** Every GitHub and Discord read fails with this status when set. */
	down: number | null;
	/** Closed pull requests per repo name; none when missing. */
	pulls: Record<
		string,
		{ merged_at: string | null; user: { id: number; type: string } }[]
	>;
	repos: { fork?: boolean; name: string; private?: boolean }[];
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
		if (url.pathname === "/orgs/renowntf/repos") {
			return json(url.searchParams.get("page") === "1" ? world.repos : []);
		}
		const repo = /^\/repos\/renowntf\/([^/]+)\/contributors$/.exec(
			url.pathname
		);
		if (repo?.[1]) {
			const people = world.contributors[decodeURIComponent(repo[1])];
			return people ? json(people) : new Response(null, { status: 204 });
		}
		const pulls = /^\/repos\/renowntf\/([^/]+)\/pulls$/.exec(url.pathname);
		if (pulls?.[1]) {
			return json(world.pulls[decodeURIComponent(pulls[1])] ?? []);
		}
		const user = /^\/user\/([0-9]+)$/.exec(url.pathname);
		const login = user?.[1] ? world.users[user[1]] : undefined;
		return login ? json({ id: Number(user?.[1]), login }) : json({}, 404);
	}) as typeof fetch;
}

beforeEach(() => {
	world = {
		// Commits alone never count: Bea has commits and no merged pull request.
		contributors: {
			renown: [{ contributions: 12, id: BEA_GITHUB.id, type: "User" }],
		},
		discordName: "Ada on Discord",
		down: null,
		pulls: {
			"forked-tool": [
				{
					merged_at: "2026-11-30T00:00:00Z",
					user: { id: BEA_GITHUB.id, type: "User" },
				},
			],
			renown: [
				{
					merged_at: "2026-11-01T00:00:00Z",
					user: { id: ADA_GITHUB.id, type: "User" },
				},
				{
					merged_at: "2026-11-02T00:00:00Z",
					user: { id: ADA_GITHUB.id, type: "User" },
				},
				{
					merged_at: "2026-11-03T00:00:00Z",
					user: { id: 41_898_282, type: "Bot" },
				},
			],
		},
		repos: [
			{ name: "renown" },
			{ fork: true, name: "forked-tool" },
			{ name: "empty-repo" },
		],
		users: {
			[String(ADA_GITHUB.id)]: ADA_GITHUB.login,
			[String(BEA_GITHUB.id)]: BEA_GITHUB.login,
		},
	};
	asked.length = 0;
	forgetOrgContributors();
	stubFetch();
	const env = testEnv as Record<string, unknown>;
	env.GITHUB_CLIENT_ID = undefined;
	env.GITHUB_CLIENT_SECRET = undefined;
	env.DISCORD_CLIENT_SECRET = undefined;
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

/** The row Better Auth writes at the end of a GitHub or Discord link. */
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

describe("GitHub's contributors of the renowntf org", () => {
	test("counts authors of merged pull requests by GitHub id, not commits, forks, bots or empty repos", async () => {
		const found = await readOrgContributors({ fetch: globalThis.fetch });
		expect([...found]).toEqual([[String(ADA_GITHUB.id), 2]]);
		expect(asked).not.toContain(
			"api.github.com/repos/renowntf/forked-tool/pulls"
		);
		expect(asked.some((path) => path.endsWith("/contributors"))).toBe(false);
	});

	test("a merged pull request counts its author; an open or closed unmerged one does not", async () => {
		world.pulls.renown = [
			...(world.pulls.renown ?? []),
			{
				merged_at: "2026-12-01T00:00:00Z",
				user: { id: BEA_GITHUB.id, type: "User" },
			},
			{ merged_at: null, user: { id: 9_000_003, type: "User" } },
			{
				merged_at: "2026-12-02T00:00:00Z",
				user: { id: 41_898_282, type: "Bot" },
			},
		];
		const found = await readOrgContributors({ fetch: globalThis.fetch });
		expect(found.get(String(BEA_GITHUB.id))).toBe(1);
		expect(found.has("9000003")).toBe(false);
		expect(found.has("41898282")).toBe(false);
	});

	test("a GitHub that does not answer throws, so no badge is taken on a bad read", async () => {
		world.down = 503;
		await expect(
			readOrgContributors({ fetch: globalThis.fetch })
		).rejects.toThrow();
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

	test("a provider is linkable only with both its id and its secret", async () => {
		const env = testEnv as Record<string, unknown>;
		env.GITHUB_CLIENT_ID = "Ov23example";
		signIn(ADA);
		expect((await readLinks()).linkable.github).toBe(false);
		env.GITHUB_CLIENT_SECRET = "example-github-secret-0123456789";
		env.DISCORD_CLIENT_SECRET = "example-discord-secret-0123456789";
		expect((await readLinks()).linkable).toEqual({
			discord: true,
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

	test("a GitHub account with commits but no merged pull request is linked without the badge", async () => {
		handOff(BEA, "github", String(BEA_GITHUB.id));
		signIn(BEA);
		expect((await readLinks()).github).toEqual({
			contributor: false,
			login: BEA_GITHUB.login,
		});
	});

	test("a Discord link becomes the bot's link, with the Discord name", async () => {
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

	test("linking the same GitHub to another merc moves it and takes the old merc's title", async () => {
		handOff(ADA, "github", String(ADA_GITHUB.id));
		signIn(ADA);
		await readLinks();
		wearContributor(ADA.steamId);
		handOff(BEA, "github", String(ADA_GITHUB.id));
		signIn(BEA);
		expect((await readLinks()).github?.login).toBe(ADA_GITHUB.login);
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
	test("a merc whose merged pull requests are gone loses the badge and the title; a failed read changes nothing", async () => {
		handOff(ADA, "github", String(ADA_GITHUB.id));
		signIn(ADA);
		await readLinks();
		wearContributor(ADA.steamId);

		world.down = 500;
		await expect(
			syncContributors(db, { fetch: globalThis.fetch }, Date.now())
		).rejects.toThrow();
		expect(await isContributor(db, ADA.steamId)).toBe(true);
		expect(walletOf(ADA.steamId)?.owned).toContain(CONTRIBUTOR_TITLE);

		world.down = null;
		world.pulls = {};
		const changed = await syncContributors(
			db,
			{ fetch: globalThis.fetch },
			Date.now()
		);
		expect(changed).toBe(1);
		expect((await readLinks()).github).toEqual({
			contributor: false,
			login: ADA_GITHUB.login,
		});
		expect(walletOf(ADA.steamId)?.owned).toEqual(["title-other"]);
	});

	test("a merc who becomes a contributor gets the badge on the next check", async () => {
		handOff(BEA, "github", String(BEA_GITHUB.id));
		signIn(BEA);
		expect((await readLinks()).github?.contributor).toBe(false);
		world.pulls.renown?.push({
			merged_at: "2026-12-03T00:00:00Z",
			user: { id: BEA_GITHUB.id, type: "User" },
		});
		expect(
			await syncContributors(db, { fetch: globalThis.fetch }, Date.now())
		).toBe(1);
		expect((await readLinks()).github?.contributor).toBe(true);
	});
});
