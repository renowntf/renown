import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Db } from "mongodb";

import {
	ADA,
	BEA,
	database,
	request,
	testEnv,
	useDiscordRoutes,
} from "./discord-routes-harness";

// GitHub's pull_request webhook (routes/github-webhook.ts): only a delivery
// signed with the hook's secret is read, and a merged pull request by a
// linked GitHub account counts at once, with the Contributor title. GitHub is
// a fetch that always fails here, so the round the hook starts changes
// nothing and nothing leaves the test.
// Example data only: the ids, logins and secrets below are made up.

useDiscordRoutes();

const db = database as unknown as Db;
const { CONTRIBUTOR_TITLE, GITHUB_LINKS } = await import(
	"./github/account-links-store"
);
const { mergedPullOf } = await import("./github/contributors");
const { githubSignature, verifyGithubSignature } = await import(
	"./github/webhook-signature"
);

const HOOK = "/api/github/webhook";
const SECRET = "example-webhook-secret-0123456789abcdef";
const WALLETS = "renown_cosmetics";
const ADA_GITHUB = { id: 9_000_001, login: "example-ada" };
const realFetch = globalThis.fetch;

function pullEvent(
	overrides: {
		action?: string;
		fork?: boolean;
		merged?: boolean;
		owner?: string;
		private?: boolean;
		user?: { id: number; login: string; type: string };
	} = {}
) {
	return {
		action: overrides.action ?? "closed",
		pull_request: {
			merged: overrides.merged ?? true,
			user: overrides.user ?? { ...ADA_GITHUB, type: "User" },
		},
		repository: {
			fork: overrides.fork ?? false,
			name: "renown",
			owner: { login: overrides.owner ?? "renowntf" },
			private: overrides.private ?? false,
		},
	};
}

async function deliver(
	payload: unknown,
	options: { event?: string; signature?: string | null } = {}
): Promise<Response> {
	const body = JSON.stringify(payload);
	const signature =
		options.signature === undefined
			? githubSignature(SECRET, body)
			: options.signature;
	return await request(HOOK, {
		body,
		headers: {
			"content-type": "application/json",
			"x-github-event": options.event ?? "pull_request",
			...(signature === null ? {} : { "x-hub-signature-256": signature }),
		},
		method: "POST",
	});
}

function linkGithub(steamId: string, userId: string): void {
	database.seed(GITHUB_LINKS, [
		{
			_id: String(ADA_GITHUB.id),
			checkedAt: null,
			contributions: 0,
			contributor: false,
			linkedAt: new Date("2026-12-01T00:00:00Z"),
			login: ADA_GITHUB.login,
			steamId,
			userId,
		},
	]);
}

beforeEach(() => {
	(testEnv as Record<string, unknown>).GITHUB_WEBHOOK_SECRET = SECRET;
	globalThis.fetch = (async () =>
		new Response("{}", { status: 503 })) as unknown as typeof fetch;
});

afterEach(async () => {
	// The round a merged pull request starts runs on: let it end on the stub.
	await new Promise((done) => setTimeout(done, 25));
	globalThis.fetch = realFetch;
	(testEnv as Record<string, unknown>).GITHUB_WEBHOOK_SECRET = undefined;
});

describe("GitHub's webhook signature", () => {
	test("only GitHub's HMAC of the exact body under the secret passes", () => {
		const body = '{"zen":"Keep it logically awesome."}';
		const good = githubSignature(SECRET, body);
		expect(verifyGithubSignature(SECRET, body, good)).toBe(true);
		expect(verifyGithubSignature(SECRET, `${body} `, good)).toBe(false);
		expect(
			verifyGithubSignature("another-secret-0123456789abcdefgh", body, good)
		).toBe(false);
		expect(verifyGithubSignature(SECRET, body, undefined)).toBe(false);
		expect(
			verifyGithubSignature(SECRET, body, good.replace("sha256=", "sha1="))
		).toBe(false);
		expect(verifyGithubSignature(SECRET, body, "sha256=abc")).toBe(false);
		expect(verifyGithubSignature(undefined, body, good)).toBe(false);
	});
});

describe("Which deliveries count", () => {
	test("a merged pull request into a public renowntf repo by a person", () => {
		expect(mergedPullOf("pull_request", pullEvent())).toEqual({
			authorId: String(ADA_GITHUB.id),
			login: ADA_GITHUB.login,
		});
		expect(mergedPullOf("push", pullEvent())).toBeNull();
		expect(
			mergedPullOf("pull_request", pullEvent({ merged: false }))
		).toBeNull();
		expect(
			mergedPullOf("pull_request", pullEvent({ action: "opened" }))
		).toBeNull();
		expect(
			mergedPullOf("pull_request", pullEvent({ private: true }))
		).toBeNull();
		expect(mergedPullOf("pull_request", pullEvent({ fork: true }))).toBeNull();
		expect(
			mergedPullOf("pull_request", pullEvent({ owner: "elsewhere" }))
		).toBeNull();
		expect(
			mergedPullOf(
				"pull_request",
				pullEvent({ user: { id: 41_898_282, login: "a-bot", type: "Bot" } })
			)
		).toBeNull();
	});
});

describe("The webhook route", () => {
	test("every delivery is refused while the secret is unset", async () => {
		(testEnv as Record<string, unknown>).GITHUB_WEBHOOK_SECRET = undefined;
		expect((await deliver(pullEvent())).status).toBe(503);
	});

	test("an unsigned or wrongly signed delivery is refused and changes nothing", async () => {
		linkGithub(ADA.steamId, ADA.id);
		const unsigned = await deliver(pullEvent(), { signature: null });
		expect(unsigned.status).toBe(401);
		expect(unsigned.headers.get("cache-control")).toBe("no-store");
		const forged = await deliver(pullEvent(), {
			signature: githubSignature("not-the-secret-0123456789abcdefgh", "{}"),
		});
		expect(forged.status).toBe(401);
		expect(database.documents(GITHUB_LINKS)[0]?.contributor).toBe(false);
	});

	test("GitHub's ping is answered once signed", async () => {
		const ping = await deliver(
			{ zen: "Design for failure." },
			{ event: "ping" }
		);
		expect(ping.status).toBe(200);
		expect(await ping.json()).toEqual({ ok: true });
	});

	test("a merged pull request by a linked GitHub counts at once, with the title", async () => {
		linkGithub(BEA.steamId, BEA.id);
		const response = await deliver(pullEvent());
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			counted: true,
			linked: true,
			ok: true,
		});
		const link = database.documents(GITHUB_LINKS)[0];
		expect([link?.contributor, link?.contributions]).toEqual([true, 1]);
		const wallet = database
			.documents(WALLETS)
			.find((row) => row._id === BEA.steamId) as
			| { owned?: string[] }
			| undefined;
		expect(wallet?.owned).toContain(CONTRIBUTOR_TITLE);
	});

	test("a closed pull request that was not merged, or by nobody linked, changes nothing", async () => {
		linkGithub(ADA.steamId, ADA.id);
		const closed = await deliver(pullEvent({ merged: false }));
		expect(await closed.json()).toEqual({ counted: false, ok: true });
		const stranger = await deliver(
			pullEvent({ user: { id: 9_000_099, login: "example-cid", type: "User" } })
		);
		expect(await stranger.json()).toEqual({
			counted: true,
			linked: false,
			ok: true,
		});
		expect(database.documents(GITHUB_LINKS)[0]?.contributor).toBe(false);
		expect(await db.collection(WALLETS).countDocuments({})).toBe(0);
	});
});
