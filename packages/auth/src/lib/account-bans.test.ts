// A ban on every server covers the site account that gets the Steam ID later.

import { expect, test } from "bun:test";
import {
	OTHER_STEAM_ID,
	STEAM_ID,
	bannedSteamIds,
	database,
	installAccountLinkingHarness,
	providersOf,
	signInWithEmail,
	signUp,
	steamTrip,
	userIdOf,
} from "./account-linking-harness";

const BANNED = "http://web.test/account?steam=banned";

installAccountLinkingHarness();

test("the first sign-in of a banned Steam ID makes a banned account and no session", async () => {
	bannedSteamIds.add(STEAM_ID);

	const trip = await steamTrip(STEAM_ID);

	expect(trip.location).toBe(BANNED);
	expect(await userIdOf(trip.sessionCookie)).toBeNull();
	expect(database.session).toHaveLength(0);
	expect(database.user).toHaveLength(1);
	expect(database.user[0]?.banned).toBe(true);
	expect(providersOf(String(database.user[0]?.id))).toEqual(["steam"]);
});

test("a banned account that signs in with Steam is told so on the account page", async () => {
	await steamTrip(STEAM_ID);
	Object.assign(database.user[0] ?? {}, { banned: true });
	database.session.length = 0;

	const trip = await steamTrip(STEAM_ID);

	expect(trip.location).toBe(BANNED);
	expect(await userIdOf(trip.sessionCookie)).toBeNull();
	expect(database.session).toHaveLength(0);
});

test("a Steam ID that is not banned signs in", async () => {
	bannedSteamIds.add(OTHER_STEAM_ID);

	const trip = await steamTrip(STEAM_ID);

	expect(await userIdOf(trip.sessionCookie)).toBe(String(database.user[0]?.id));
	expect(database.user[0]?.banned).not.toBe(true);
});

test("an account that connects a banned Steam ID is banned and signed out", async () => {
	bannedSteamIds.add(STEAM_ID);
	const emailCookie = await signUp("merc@example.com");
	const userId = await userIdOf(emailCookie);
	const otherCookie = await signUp("other@example.com");

	await steamTrip(STEAM_ID, { link: true, startCookie: emailCookie });

	expect(await userIdOf(emailCookie)).toBeNull();
	expect(database.user.find((row) => row.id === userId)?.banned).toBe(true);
	// The Steam ID is on the account, so lifting the ban finds it.
	expect(providersOf(userId)).toEqual(["credential", "steam"]);
	expect((await signInWithEmail("merc@example.com")).status).toBe(403);
	expect(await userIdOf(otherCookie)).not.toBeNull();
});

test("an account that already has the Steam ID is left as it is", async () => {
	const first = await steamTrip(STEAM_ID);
	bannedSteamIds.add(STEAM_ID);

	const again = await steamTrip(STEAM_ID);

	expect(await userIdOf(again.sessionCookie)).toBe(
		await userIdOf(first.sessionCookie)
	);
	expect(database.user[0]?.banned).not.toBe(true);
});
