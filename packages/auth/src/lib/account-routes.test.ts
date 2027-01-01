// Which account routes the API answers: the ones the site uses. The rest say
// 404 and leave the account as it was.

import { expect, test } from "bun:test";
import {
	database,
	get,
	installAccountLinkingHarness,
	PASSWORD,
	post,
	providersOf,
	signInWithEmail,
	signUp,
	STEAM_ID,
	steamTrip,
	userIdOf,
} from "./account-linking-harness";

installAccountLinkingHarness();

const CLOSED_GETS = [
	"/account-info",
	"/delete-user/callback",
	"/list-sessions",
];
const CLOSED_POSTS: Record<string, Record<string, unknown>> = {
	"/change-email": { newEmail: "other@example.com" },
	"/change-password": {
		currentPassword: PASSWORD,
		newPassword: "another long password",
	},
	"/delete-user": { password: PASSWORD },
	"/get-access-token": { providerId: "steam" },
	"/refresh-token": { providerId: "steam" },
	"/revoke-session": { token: "any" },
	"/revoke-sessions": {},
	"/unlink-account": { providerId: "steam" },
	"/verify-password": { password: PASSWORD },
};

/** An account with an email and Steam, signed in twice. */
async function joinedAccount() {
	const cookie = await signUp("merc@example.com");
	await steamTrip(STEAM_ID, { link: true, startCookie: cookie });
	await signInWithEmail("merc@example.com");
	return { cookie, userId: await userIdOf(cookie) };
}

test("routes the site does not use answer 404 and change nothing", async () => {
	const { cookie, userId } = await joinedAccount();
	const before = structuredClone(database);

	for (const path of CLOSED_GETS) {
		const answer = await get(path, cookie);
		expect([path, answer.status]).toEqual([path, 404]);
	}
	for (const [path, body] of Object.entries(CLOSED_POSTS)) {
		const answer = await post(path, body, cookie);
		expect([path, answer.status]).toEqual([path, 404]);
	}

	expect(database).toEqual(before);
	expect(providersOf(userId)).toEqual(["credential", "steam"]);
	expect(database.session).toHaveLength(2);
});

test("the password stays on the account, and still signs in", async () => {
	const { cookie, userId } = await joinedAccount();

	const answer = await post(
		"/unlink-account",
		{ providerId: "credential" },
		cookie
	);

	expect(answer.status).toBe(404);
	expect(providersOf(userId)).toEqual(["credential", "steam"]);
	expect((await signInWithEmail("merc@example.com")).status).toBe(200);
});

test("signing out the other devices keeps this one, and other accounts", async () => {
	const { cookie, userId } = await joinedAccount();
	const other = await signUp("other@example.com");
	expect(database.session).toHaveLength(3);

	const answer = await post("/revoke-other-sessions", {}, cookie);

	expect(answer.status).toBe(200);
	expect(database.session).toHaveLength(2);
	expect(await userIdOf(cookie)).toBe(userId);
	expect(await userIdOf(other)).not.toBeNull();
	// Pressed again after a lost answer: nothing more to do, and no error.
	expect((await post("/revoke-other-sessions", {}, cookie)).status).toBe(200);
});

test("the routes the account page uses still answer", async () => {
	const { cookie, userId } = await joinedAccount();

	const accounts = await get("/list-accounts", cookie);
	expect(accounts.status).toBe(200);
	expect(await accounts.json()).toHaveLength(2);

	const zone = { timeZone: "Europe/Amsterdam" };
	expect((await post("/update-user", zone, cookie)).status).toBe(200);
	expect(database.user.find((user) => user.id === userId)).toMatchObject(zone);

	expect((await post("/sign-out", {}, cookie)).status).toBe(200);
	expect(await userIdOf(cookie)).toBeNull();
	expect(database.session).toHaveLength(1);
});
