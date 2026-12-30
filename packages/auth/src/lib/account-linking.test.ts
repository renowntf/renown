// Joining accounts: email and Steam both ways, and what a join keeps.

import { expect, test } from "bun:test";
import {
	PASSWORD,
	STEAM_ID,
	database,
	joins,
	post,
	providersOf,
	signInWithEmail,
	signUp,
	steamLinks,
	steamTrip,
	userIdOf,
	installAccountLinkingHarness,
} from "./account-linking-harness";

installAccountLinkingHarness();

test("an email account connects Steam and then signs in either way", async () => {
	const emailCookie = await signUp("merc@example.com");
	const userId = await userIdOf(emailCookie);

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=connected");
	expect(database.user).toHaveLength(1);
	expect(providersOf(userId)).toEqual(["credential", "steam"]);
	expect(steamLinks).toEqual([{ steamId: STEAM_ID, userId: userId ?? "" }]);

	const bySteam = await steamTrip(STEAM_ID);
	expect(bySteam.location).toBe("http://web.test/?steam=connected");
	expect(await userIdOf(bySteam.sessionCookie)).toBe(userId);
	expect(database.user).toHaveLength(1);
	expect(database.user[0]?.email).toBe("merc@example.com");

	const again = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});
	expect(again.location).toBe("http://web.test/account?steam=already");
});

test("connecting a Steam ID that has its own account joins the two", async () => {
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	const steamUserId = await userIdOf(steamCookie);
	const emailCookie = await signUp("merc@example.com");
	const emailUserId = await userIdOf(emailCookie);
	expect(database.user).toHaveLength(2);

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=joined");
	expect(joins).toEqual([
		{
			fromUserId: emailUserId ?? "",
			intoUserId: steamUserId ?? "",
			steamId: STEAM_ID,
		},
	]);
	expect(database.user).toHaveLength(1);
	expect(database.user[0]).toMatchObject({
		email: "merc@example.com",
		id: steamUserId,
	});
	expect(providersOf(steamUserId)).toEqual(["credential", "steam"]);
	expect(providersOf(emailUserId)).toEqual([]);
	// The browser moves to the account that stays; the old session is gone.
	expect(await userIdOf(linked.sessionCookie)).toBe(steamUserId);
	expect(await userIdOf(emailCookie)).toBeNull();
	expect(await userIdOf(steamCookie)).toBe(steamUserId);

	const byEmail = await signInWithEmail("merc@example.com");
	expect(await userIdOf(byEmail.cookie)).toBe(steamUserId);
});

test("a Steam account adds an email and password of its own", async () => {
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	const steamUserId = await userIdOf(steamCookie);

	const added = await post(
		"/renown/add-email",
		{ email: "Merc@Example.com", password: PASSWORD },
		steamCookie
	);

	expect(added.status).toBe(200);
	expect(await added.json()).toEqual({
		email: "merc@example.com",
		joined: false,
	});
	expect(database.user[0]).toMatchObject({
		email: "merc@example.com",
		emailVerified: false,
	});
	expect(providersOf(steamUserId)).toEqual(["credential", "steam"]);
	const byEmail = await signInWithEmail("merc@example.com");
	expect(await userIdOf(byEmail.cookie)).toBe(steamUserId);

	const twice = await post(
		"/renown/add-email",
		{ email: "second@example.com", password: PASSWORD },
		steamCookie
	);
	expect(twice.status).toBe(409);
});

test("adding an email that has an account joins it only with its password", async () => {
	const emailCookie = await signUp("merc@example.com");
	const emailUserId = await userIdOf(emailCookie);
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	const steamUserId = await userIdOf(steamCookie);

	const guessed = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: "a wrong password" },
		steamCookie
	);
	expect(guessed.status).toBe(400);
	expect(joins).toHaveLength(0);
	expect(database.user).toHaveLength(2);
	expect(providersOf(steamUserId)).toEqual(["steam"]);
	expect(await userIdOf(emailCookie)).toBe(emailUserId);

	const proven = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: PASSWORD },
		steamCookie
	);
	expect(proven.status).toBe(200);
	expect(await proven.json()).toEqual({
		email: "merc@example.com",
		joined: true,
	});
	expect(joins).toEqual([
		{
			fromUserId: emailUserId ?? "",
			intoUserId: steamUserId ?? "",
			steamId: STEAM_ID,
		},
	]);
	expect(database.user).toHaveLength(1);
	expect(database.user[0]).toMatchObject({
		email: "merc@example.com",
		id: steamUserId,
	});
	expect(await userIdOf(emailCookie)).toBeNull();
	expect(await userIdOf(steamCookie)).toBe(steamUserId);
	const byEmail = await signInWithEmail("merc@example.com");
	expect(await userIdOf(byEmail.cookie)).toBe(steamUserId);
	const bySteam = await steamTrip(STEAM_ID);
	expect(await userIdOf(bySteam.sessionCookie)).toBe(steamUserId);
});

test("a join keeps the higher role", async () => {
	const emailCookie = await signUp("boss@example.com");
	const emailUserId = await userIdOf(emailCookie);
	const admins = database.user.find((user) => user.id === emailUserId);
	if (admins) {
		admins.role = "admin";
	}
	await steamTrip(STEAM_ID);

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=joined");
	expect(database.user).toHaveLength(1);
	expect(database.user[0]?.role).toBe("admin");
});

test("a join keeps the time zone the merc picked", async () => {
	const emailCookie = await signUp("merc@example.com");
	await post("/update-user", { timeZone: "Europe/Amsterdam" }, emailCookie);
	await steamTrip(STEAM_ID);

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=joined");
	expect(database.user).toHaveLength(1);
	expect(database.user[0]?.timeZone).toBe("Europe/Amsterdam");
});

test("with two time zones the one of the account that stays counts", async () => {
	const emailCookie = await signUp("merc@example.com");
	await post("/update-user", { timeZone: "Europe/Amsterdam" }, emailCookie);
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	await post("/update-user", { timeZone: "Asia/Singapore" }, steamCookie);

	await steamTrip(STEAM_ID, { link: true, startCookie: emailCookie });

	expect(database.user).toHaveLength(1);
	expect(database.user[0]?.timeZone).toBe("Asia/Singapore");
});
