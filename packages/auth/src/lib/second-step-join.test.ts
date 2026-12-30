// Joining accounts never goes around two-step sign-in, and never loses it.

import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import {
	database,
	installAccountLinkingHarness,
	PASSWORD,
	post,
	signUp,
	STEAM_ID,
	steamTrip,
	userIdOf,
} from "./account-linking-harness";
import { addApp, codeNow, confirm, wait } from "./second-step-test-kit";

installAccountLinkingHarness();
beforeEach(() => {
	setSystemTime(new Date("2026-12-22T12:00:00Z"));
});
afterEach(() => {
	setSystemTime();
});

test("a password alone does not join a guarded email account", async () => {
	await addApp(await signUp("merc@example.com"));
	const steam = (await steamTrip(STEAM_ID)).sessionCookie ?? "";

	const answer = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: PASSWORD },
		steam
	);

	expect(answer.status).toBe(409);
	expect(database.user).toHaveLength(2);
});

test("Steam alone does not put an email on a guarded Steam account", async () => {
	await addApp((await steamTrip(STEAM_ID)).sessionCookie ?? "");
	const email = await signUp("spy@example.com");

	const linked = await steamTrip(STEAM_ID, { link: true, startCookie: email });

	expect(linked.location).toBe("http://web.test/account?steam=taken");
	expect(database.user).toHaveLength(2);
});

test("a guarded email account that connects Steam keeps its guard", async () => {
	const steam = (await steamTrip(STEAM_ID)).sessionCookie;
	const steamUserId = await userIdOf(steam);
	const app = await addApp(await signUp("merc@example.com"));
	wait(60_000);
	await confirm(app.cookie, {
		action: "methods",
		code: codeNow(app.secret),
		method: "app",
	});

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: app.cookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=joined");
	expect(database.user).toHaveLength(1);
	expect(database.user[0]).toMatchObject({
		id: steamUserId,
		twoFactorEnabled: true,
	});
	expect(database.twoFactor).toHaveLength(1);
	expect(database.twoFactor[0]).toMatchObject({ userId: steamUserId });
});
