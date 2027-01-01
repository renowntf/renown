// GitHub and Discord link to an account with Steam and never sign in.
// Example data only: the ids, secrets and addresses below are made up.

import { beforeEach, describe, expect, test } from "bun:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

import {
	linkableProviders,
	linkFailedURL,
	linkProviders,
	SIGN_IN_REFUSED,
	STEAM_FIRST,
	socialLinksOnly,
} from "./social-links";

const WEB = "http://web.test";
const API = "http://renown.test/api/auth";
const ENV = {
	GITHUB_CLIENT_ID: "Ov23example0000000000",
	GITHUB_CLIENT_SECRET: "example-github-secret-0123",
	RENOWN_WEB_URL: WEB,
};

describe("which providers can link", () => {
	test("GitHub needs both its client id and its secret; Discord links by the bot only", () => {
		expect(Object.keys(linkProviders(ENV))).toEqual(["github"]);
		expect(linkableProviders(ENV)).toEqual({ discord: false, github: true });
		expect(
			linkableProviders({ ...ENV, GITHUB_CLIENT_SECRET: undefined })
		).toEqual({ discord: false, github: false });
		expect(linkableProviders({ RENOWN_WEB_URL: WEB })).toEqual({
			discord: false,
			github: false,
		});
	});

	test("the callback comes back through the site, and nobody signs up", () => {
		const github = linkProviders({ ...ENV, RENOWN_WEB_URL: `${WEB}/` }).github;
		expect(github?.redirectURI).toBe(`${WEB}/api/auth/callback/github`);
		expect(github?.disableSignUp).toBe(true);
	});
});

type Row = Record<string, unknown>;
const database: Record<string, Row[]> = {
	account: [],
	session: [],
	user: [],
	verification: [],
};

const auth = betterAuth({
	account: {
		accountLinking: {
			allowDifferentEmails: true,
			enabled: true,
			trustedProviders: ["github", "discord"],
		},
	},
	baseURL: "http://renown.test",
	database: memoryAdapter(database),
	emailAndPassword: {
		enabled: true,
		password: {
			hash: (password) => Promise.resolve(`test-hash:${password}`),
			verify: ({ hash, password }) =>
				Promise.resolve(hash === `test-hash:${password}`),
		},
	},
	onAPIError: { errorURL: linkFailedURL(ENV) },
	plugins: [socialLinksOnly()],
	secret: "renown-test-secret-012345678901234567890123",
	socialProviders: linkProviders(ENV),
	trustedOrigins: [WEB],
});

async function post(path: string, body: unknown, cookie?: string) {
	const response = await auth.handler(
		new Request(`${API}${path}`, {
			body: JSON.stringify(body),
			headers: {
				"content-type": "application/json",
				origin: WEB,
				...(cookie ? { cookie } : {}),
			},
			method: "POST",
		})
	);
	return {
		body: (await response.json().catch(() => null)) as Record<
			string,
			unknown
		> | null,
		cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
		status: response.status,
	};
}

async function signUp(email: string): Promise<{ cookie: string; id: string }> {
	const answer = await post("/sign-up/email", {
		email,
		name: "Example Merc",
		password: "correct horse battery",
	});
	const user = (answer.body as { user: { id: string } }).user;
	return { cookie: answer.cookie, id: user.id };
}

function giveSteam(userId: string) {
	database.account?.push({
		accountId: "76561198000000001",
		createdAt: new Date(),
		id: `steam-${userId}`,
		providerId: "steam",
		updatedAt: new Date(),
		userId,
	});
}

beforeEach(() => {
	for (const rows of Object.values(database)) {
		rows.length = 0;
	}
});

describe("linking, never signing in", () => {
	test("GitHub and Discord cannot sign anybody in", async () => {
		for (const provider of ["github", "discord"]) {
			const answer = await post("/sign-in/social", {
				callbackURL: `${WEB}/`,
				provider,
			});
			expect(answer.status).toBe(403);
			expect(answer.body?.message).toBe(SIGN_IN_REFUSED);
		}
		expect(database.user).toHaveLength(0);
	});

	test("a guest cannot start a link", async () => {
		const answer = await post("/link-social", { provider: "github" });
		expect(answer.status).toBe(401);
	});

	test("an account without Steam is told to connect Steam first", async () => {
		const merc = await signUp("merc@example.com");
		const answer = await post(
			"/link-social",
			{ callbackURL: `${WEB}/account`, provider: "github" },
			merc.cookie
		);
		expect(answer.status).toBe(403);
		expect(answer.body?.message).toBe(STEAM_FIRST);
	});

	test("an account with Steam goes to GitHub, back through the site", async () => {
		const merc = await signUp("merc@example.com");
		giveSteam(merc.id);
		const answer = await post(
			"/link-social",
			{ callbackURL: `${WEB}/account?linked=github`, provider: "github" },
			merc.cookie
		);
		expect(answer.status).toBe(200);
		const url = new URL(String(answer.body?.url));
		expect(url.host).toBe("github.com");
		expect(url.searchParams.get("redirect_uri")).toBe(
			`${WEB}/api/auth/callback/github`
		);
		expect(url.searchParams.get("client_id")).toBe(ENV.GITHUB_CLIENT_ID);
	});

	test("an answer from GitHub whose link is gone ends on the account page", async () => {
		for (const query of [
			"error=access_denied&state=gone",
			"code=example&state=gone",
			"",
		]) {
			const answer = await auth.handler(
				new Request(`${API}/callback/github?${query}`)
			);
			expect(answer.status).toBe(302);
			const end = new URL(answer.headers.get("location") ?? "", API);
			expect(`${end.origin}${end.pathname}`).toBe(`${WEB}/account`);
			expect(end.searchParams.get("linked")).toBe("github");
			expect(end.searchParams.get("error")).toBeTruthy();
		}
	});
});
