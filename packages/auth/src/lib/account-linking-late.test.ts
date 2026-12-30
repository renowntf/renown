// Steam's answer comes back after the state of the trip is gone: Connect Steam
// says so on the account page, an ordinary sign-in goes on to Play.

import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import {
	database,
	installAccountLinkingHarness,
	OTHER_STEAM_ID,
	providersOf,
	signUp,
	STEAM_ID,
	steamTrip,
	userIdOf,
} from "./account-linking-harness";
import { wait } from "./second-step-test-kit";

const TOO_LONG = 11 * 60_000;
const EXPIRED = "http://web.test/account?steam=expired";

installAccountLinkingHarness();
beforeEach(() => {
	setSystemTime(new Date("2026-12-22T12:00:00Z"));
});
afterEach(() => {
	setSystemTime();
});

test("Connect Steam that took too long says so on the account page", async () => {
	const cookie = await signUp("merc@example.com");

	const late = await steamTrip(STEAM_ID, {
		link: true,
		onSteam: () => wait(TOO_LONG),
		startCookie: cookie,
	});

	expect(late.location).toBe(EXPIRED);
	expect(providersOf(await userIdOf(cookie))).toEqual(["credential"]);
});

test("a late answer for a Steam account that is connected by now says that", async () => {
	const cookie = await signUp("merc@example.com");
	const connectMeanwhile = (steamId: string) => async () => {
		await steamTrip(steamId, { link: true, startCookie: cookie });
		wait(TOO_LONG);
	};

	const same = await steamTrip(STEAM_ID, {
		link: true,
		onSteam: connectMeanwhile(STEAM_ID),
		startCookie: cookie,
	});
	expect(same.location).toBe("http://web.test/account?steam=already");

	const other = await steamTrip(OTHER_STEAM_ID, {
		link: true,
		onSteam: () => wait(TOO_LONG),
		startCookie: cookie,
	});
	expect(other.location).toBe(EXPIRED);
});

test("a late sign-in answer in a browser that is signed in goes to Play", async () => {
	const { sessionCookie } = await steamTrip(STEAM_ID);

	const late = await steamTrip(STEAM_ID, {
		onSteam: () => wait(TOO_LONG),
		returnCookie: sessionCookie,
	});

	expect(late.location).toBe("http://web.test/");
	expect(database.user).toHaveLength(1);
});
