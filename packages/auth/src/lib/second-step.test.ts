// Two-step sign-in: setting it up, signing in with it, and "Confirm it's you".

import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import {
	database,
	get,
	installAccountLinkingHarness,
	PASSWORD,
	post,
	sessionCookieOf,
	signUp,
	STEAM_ID,
	steamTrip,
	userIdOf,
} from "./account-linking-harness";
import {
	type SecondStepEventKind,
	setSecondStepEvents,
} from "./second-step-events";
import {
	addApp,
	addPasskey,
	codeNow,
	confirm,
	enableApp,
	wait,
	wrongCode,
} from "./second-step-test-kit";
import { matchingStep, totpCode } from "./second-step-totp";

const MINUTE = 60_000;
const events: SecondStepEventKind[] = [];

installAccountLinkingHarness();
beforeEach(() => {
	setSystemTime(new Date("2026-12-22T12:00:00Z"));
	events.length = 0;
	setSecondStepEvents(({ kind }) => {
		events.push(kind);
		return Promise.resolve();
	});
});
afterEach(() => {
	setSecondStepEvents(null);
	setSystemTime();
});

const statusOf = async (cookie: string) =>
	(await (await get("/second-step/status", cookie)).json()) as Record<
		string,
		unknown
	>;

/** Signs in with the password; the answer waits for the second step. */
async function startSignIn() {
	const response = await post("/sign-in/email", {
		email: "merc@example.com",
		password: PASSWORD,
	});
	const waiting = response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";", 1)[0] ?? "")
		.filter((cookie) => cookie.includes("two_factor"))
		.join("; ");
	return { body: await response.json(), waiting };
}

test("the codes are the ones of the standard (RFC 6238)", () => {
	const secret = "12345678901234567890";
	expect(totpCode(secret, 1)).toBe("287082");
	expect(totpCode(secret, 37_037_036)).toBe("081804");
	const now = 1_111_111_109_000;
	expect(matchingStep(secret, "081804", now)).toBe(37_037_036);
	expect(matchingStep(secret, "081804", now + MINUTE)).toBeNull();
	expect(matchingStep(secret, "81804", now)).toBeNull();
});

test("setting up an authenticator passes the second step on that session", async () => {
	const app = await addApp(await signUp("merc@example.com"));

	expect(app.codes).toHaveLength(10);
	expect(events).toEqual(["app_added"]);
	expect(await statusOf(app.cookie)).toEqual({
		codesLeft: 10,
		hasPassword: true,
		methods: { app: true, passkeys: 0 },
		passed: true,
		signInAgain: false,
	});
	// What is stored gives neither the secret nor a code away.
	const stored = JSON.stringify(database.twoFactor);
	expect(stored).not.toContain(app.secret);
	expect(stored).not.toContain(app.codes[0] ?? "no code");
});

test("the first authenticator or passkey needs a sign-in from the last hour", async () => {
	const cookie = await signUp("merc@example.com");
	wait(61 * MINUTE);

	const app = await enableApp(cookie);
	expect(app.status).toBe(403);
	expect(await app.json()).toMatchObject({ code: "sign_in_again" });
	const passkey = await get("/passkey/generate-register-options", cookie);
	expect(passkey.status).toBe(403);
	expect(await statusOf(cookie)).toMatchObject({ signInAgain: true });
	expect(database.twoFactor).toHaveLength(0);
});

test("a sign-in from the game's window sets up no way to sign in", async () => {
	const mine = (await steamTrip(STEAM_ID)).sessionCookie ?? "";
	expect(await statusOf(mine)).toMatchObject({ signInAgain: false });
	Object.assign(database.session[0] ?? {}, { inGame: true });

	expect(await statusOf(mine)).toMatchObject({ signInAgain: true });
	const passkey = await get("/passkey/generate-register-options", mine);
	expect(passkey.status).toBe(403);
	expect(await passkey.json()).toMatchObject({ code: "sign_in_again" });
	const email = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: PASSWORD },
		mine
	);
	expect(email.status).toBe(403);
	expect(database.account).toHaveLength(1);
});

test("a password alone no longer signs in, and a code counts once", async () => {
	const app = await addApp(await signUp("merc@example.com"));
	const used = codeNow(app.secret);
	const first = await startSignIn();
	expect(first.body).toMatchObject({ twoFactorRedirect: true });

	const replayed = await post(
		"/two-factor/verify-totp",
		{ code: used },
		first.waiting
	);
	expect(replayed.status).toBe(401);

	wait(MINUTE);
	const passed = await post(
		"/two-factor/verify-totp",
		{ code: codeNow(app.secret) },
		first.waiting
	);
	expect(passed.status).toBe(200);
	const cookie = sessionCookieOf(passed) ?? "";
	expect(await statusOf(cookie)).toMatchObject({ passed: true });
});

test("a recovery code signs in once and is used up", async () => {
	const app = await addApp(await signUp("merc@example.com"));
	const code = app.codes[0];

	const first = await startSignIn();
	const passed = await post(
		"/two-factor/verify-backup-code",
		{ code },
		first.waiting
	);
	expect(passed.status).toBe(200);
	const cookie = sessionCookieOf(passed) ?? "";
	expect(await statusOf(cookie)).toMatchObject({ codesLeft: 9, passed: true });
	expect(events).toContain("code_used");

	const again = await confirm(cookie, { code, method: "recovery" });
	expect(again.status).toBe(401);
	const other = await confirm(cookie, {
		code: app.codes[1],
		method: "recovery",
	});
	expect(other.status).toBe(200);
	expect(await statusOf(cookie)).toMatchObject({ codesLeft: 8 });
});

test("a Steam sign-in has not passed the second step until it is confirmed", async () => {
	const steam = (await steamTrip(STEAM_ID)).sessionCookie ?? "";
	const app = await addApp(steam);
	const later = (await steamTrip(STEAM_ID)).sessionCookie ?? "";
	expect(await statusOf(later)).toMatchObject({
		hasPassword: false,
		passed: false,
	});

	wait(MINUTE);
	const code = codeNow(app.secret);
	expect((await confirm(later, { code, method: "app" })).status).toBe(200);
	expect(await statusOf(later)).toMatchObject({ passed: true });
	const replayed = await confirm(later, { code, method: "app" });
	expect(replayed.status).toBe(401);
	expect(await replayed.json()).toMatchObject({ code: "INVALID_CODE" });
});

test("five wrong codes make the account wait 15 minutes", async () => {
	const app = await addApp(await signUp("merc@example.com"));
	wait(MINUTE);
	events.length = 0;
	for (let tries = 0; tries < 5; tries += 1) {
		const code = wrongCode(app.secret);
		const answer = await confirm(app.cookie, { code, method: "app" });
		expect(answer.status).toBe(401);
	}
	expect(events).toEqual([
		"check_failed",
		"check_failed",
		"check_failed",
		"check_failed",
		"locked",
	]);

	const right = () =>
		confirm(app.cookie, { code: codeNow(app.secret), method: "app" });
	const locked = await right();
	expect(locked.status).toBe(429);
	expect(await locked.json()).toMatchObject({
		code: "ACCOUNT_TEMPORARILY_LOCKED",
	});
	wait(14 * MINUTE);
	expect((await right()).status).toBe(429);
	wait(2 * MINUTE);
	expect((await right()).status).toBe(200);
});

test("many tries at the same moment get no more than the limit", async () => {
	const app = await addApp(await signUp("merc@example.com"));
	wait(MINUTE);
	const code = wrongCode(app.secret);
	const answers = await Promise.all(
		Array.from({ length: 12 }, () =>
			confirm(app.cookie, { code, method: "app" })
		)
	);
	expect(answers.filter(({ status }) => status === 401)).toHaveLength(5);
	expect(answers.filter(({ status }) => status === 429)).toHaveLength(7);
});

test("changing the ways in asks every time, for that action only", async () => {
	const app = await addApp(await signUp("merc@example.com"));
	const disable = () =>
		post("/two-factor/disable", { password: PASSWORD }, app.cookie);
	const say = (action?: string) => {
		wait(MINUTE);
		const code = codeNow(app.secret);
		return confirm(app.cookie, {
			code,
			method: "app",
			...(action ? { action } : {}),
		});
	};

	const asked = await disable();
	expect(asked.status).toBe(403);
	expect(await asked.json()).toMatchObject({
		action: "methods",
		code: "confirm_it_is_you",
	});
	await say();
	expect((await disable()).status).toBe(403);
	await say("role:someone");
	expect((await disable()).status).toBe(403);
	await say("methods");
	wait(3 * MINUTE);
	expect((await disable()).status).toBe(403);

	await say("methods");
	const codes = await post(
		"/two-factor/generate-backup-codes",
		{ password: PASSWORD },
		app.cookie
	);
	expect(codes.status).toBe(200);
	// The confirmation went with the new codes.
	expect((await disable()).status).toBe(403);

	await say("methods");
	expect((await disable()).status).toBe(200);
	expect(events).toContain("app_removed");
	expect(database.twoFactor).toHaveLength(0);
	expect(database.session.every((row) => !row.secondStepAt)).toBe(true);
});

test("an account with an authenticator can't swap it without removing it", async () => {
	const app = await addApp(await signUp("merc@example.com"));
	expect((await enableApp(app.cookie)).status).toBe(409);
	const again = await post(
		"/two-factor/verify-totp",
		{ code: codeNow(app.secret) },
		app.cookie
	);
	expect(again.status).toBe(409);
	const code = app.codes[0];
	const recovery = await post(
		"/two-factor/verify-backup-code",
		{ code },
		app.cookie
	);
	expect(recovery.status).toBe(409);
});

test("adding a sign-in email asks an account with a second step", async () => {
	const steam = (await steamTrip(STEAM_ID)).sessionCookie ?? "";
	const app = await addApp(steam);
	const add = () =>
		post(
			"/renown/add-email",
			{ email: "merc@example.com", password: PASSWORD },
			app.cookie
		);
	const asked = await add();
	expect(asked.status).toBe(403);
	expect(await asked.json()).toMatchObject({ action: "email" });

	wait(MINUTE);
	const code = codeNow(app.secret);
	await confirm(app.cookie, { action: "email", code, method: "app" });
	expect((await add()).status).toBe(200);
});

test("a passkey confirms, once per question and only with a fingerprint or PIN", async () => {
	const cookie = await signUp("merc@example.com");
	const passkey = addPasskey((await userIdOf(cookie)) ?? "");
	const ask = async () => {
		const response = await post("/second-step/passkey-options", {}, cookie);
		expect(response.status).toBe(200);
		const { challenge } = (await response.json()) as { challenge: string };
		return challenge;
	};
	const send = async (response: object) =>
		(await confirm(cookie, { method: "passkey", response })).status;

	expect(await send(passkey.answer(await ask(), { person: false }))).toBe(401);
	const elsewhere = { origin: "http://evil.test" };
	expect(await send(passkey.answer(await ask(), elsewhere))).toBe(401);
	expect(await statusOf(cookie)).toMatchObject({ passed: false });

	const right = passkey.answer(await ask());
	expect(await send(right)).toBe(200);
	expect(await statusOf(cookie)).toMatchObject({
		codesLeft: null,
		methods: { app: false, passkeys: 1 },
		passed: true,
	});
	expect(await send(right)).toBe(401);
});

test("someone else's passkey confirms nothing", async () => {
	const mine = await signUp("merc@example.com");
	addPasskey((await userIdOf(mine)) ?? "");
	const theirs = await signUp("spy@example.com");
	const passkey = addPasskey((await userIdOf(theirs)) ?? "");
	const options = await post("/second-step/passkey-options", {}, mine);
	const { challenge } = (await options.json()) as { challenge: string };

	const answer = await confirm(mine, {
		method: "passkey",
		response: passkey.answer(challenge),
	});
	expect(answer.status).toBe(401);
});

test("signing in with a passkey passes the second step", async () => {
	const userId = (await userIdOf(await signUp("merc@example.com"))) ?? "";
	const passkey = addPasskey(userId);
	const signIn = async (person: boolean) => {
		const asked = await get("/passkey/generate-authenticate-options");
		const options = (await asked.json()) as Record<string, string>;
		expect(options.userVerification).toBe("required");
		const cookie = asked.headers
			.getSetCookie()
			.map((each) => each.split(";", 1)[0])
			.join("; ");
		const response = passkey.answer(options.challenge ?? "", { person });
		return post("/passkey/verify-authentication", { response }, cookie);
	};

	const unchecked = await signIn(false);
	expect(unchecked.status).toBeGreaterThanOrEqual(400);
	expect(sessionCookieOf(unchecked)).toBeUndefined();

	const passed = await signIn(true);
	expect(passed.status).toBe(200);
	const cookie = sessionCookieOf(passed) ?? "";
	expect(await userIdOf(cookie)).toBe(userId);
	expect(await statusOf(cookie)).toMatchObject({ passed: true });
});

test("nobody can mark a session as passed from outside", async () => {
	const cookie = await signUp("merc@example.com");
	await post("/update-session", { secondStepAt: new Date() }, cookie);
	await post(
		"/update-session",
		{ confirmedAt: new Date(), confirmedFor: "methods" },
		cookie
	);
	await post("/update-user", { twoFactorEnabled: true }, cookie);
	expect(await statusOf(cookie)).toMatchObject({ passed: false });
	expect(database.session.every((row) => !row.confirmedFor)).toBe(true);
	expect(database.user.every((row) => !row.twoFactorEnabled)).toBe(true);
});

test("Better Auth's own staff routes and the unused code routes are closed", async () => {
	const cookie = await signUp("merc@example.com");
	const user = database.user[0];
	if (user) {
		user.role = "admin";
	}
	const users = await get("/admin/list-users?limit=1", cookie);
	expect(users.status).toBe(404);
	const role = { role: "admin", userId: user?.id };
	expect((await post("/admin/set-role", role, cookie)).status).toBe(404);
	for (const path of [
		"/two-factor/get-totp-uri",
		"/two-factor/send-otp",
		"/two-factor/verify-otp",
	]) {
		const body = { code: "123456", password: PASSWORD };
		expect((await post(path, body, cookie)).status).toBe(404);
	}
});
