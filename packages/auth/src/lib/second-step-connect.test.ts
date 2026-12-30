// Connecting Steam on an account with two-step sign-in asks to confirm first,
// once per trip. Accounts without it: account-linking.test.ts.

import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import {
	database,
	installAccountLinkingHarness,
	providersOf,
	signUp,
	STEAM_ID,
	steamTrip,
	userIdOf,
} from "./account-linking-harness";
import {
	addApp,
	addPasskey,
	codeNow,
	confirm,
	wait,
} from "./second-step-test-kit";

const MINUTE = 60_000;
const ASKS = "http://web.test/account?steam=confirm";
const CONNECTED = "http://web.test/account?steam=connected";

installAccountLinkingHarness();
beforeEach(() => {
	setSystemTime(new Date("2026-12-22T12:00:00Z"));
});
afterEach(() => {
	setSystemTime();
});

const connect = async (cookie: string) =>
	(await steamTrip(STEAM_ID, { link: true, startCookie: cookie })).location;

/** Confirms with the next code of the authenticator; each counts once. */
async function confirmFor(
	action: string,
	{ cookie, secret }: { cookie: string; secret: string }
) {
	wait(MINUTE);
	const answer = await confirm(cookie, {
		action,
		code: codeNow(secret),
		method: "app",
	});
	expect(answer.status).toBe(200);
}

test("without a confirmation it leads to the account page", async () => {
	const app = await addApp(await signUp("merc@example.com"));

	expect(await connect(app.cookie)).toBe(ASKS);
	expect(providersOf(await userIdOf(app.cookie))).toEqual(["credential"]);
	// No trip to Steam was started.
	expect(
		database.verification.filter(({ identifier }) =>
			String(identifier).startsWith("renown:steam:")
		)
	).toEqual([]);
});

test("a passkey counts as two-step sign-in too", async () => {
	const cookie = await signUp("merc@example.com");
	addPasskey((await userIdOf(cookie)) ?? "");

	expect(await connect(cookie)).toBe(ASKS);
});

test("one confirmation is good for one trip to Steam", async () => {
	const app = await addApp(await signUp("merc@example.com"));
	await confirmFor("methods", app);

	expect(await connect(app.cookie)).toBe(CONNECTED);
	expect(providersOf(await userIdOf(app.cookie))).toEqual([
		"credential",
		"steam",
	]);
	expect(await connect(app.cookie)).toBe(ASKS);
});

test("it counts for two minutes, and only for this action", async () => {
	const app = await addApp(await signUp("merc@example.com"));

	await confirmFor("email", app);
	expect(await connect(app.cookie)).toBe(ASKS);

	await confirmFor("methods", app);
	wait(2 * MINUTE + 1000);
	expect(await connect(app.cookie)).toBe(ASKS);
	expect(providersOf(await userIdOf(app.cookie))).toEqual(["credential"]);
});
