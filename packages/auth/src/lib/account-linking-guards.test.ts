// Account linking refusals: what is never joined, taken over or signed up.

import { expect, test } from "bun:test";
import {
	OTHER_STEAM_ID,
	PASSWORD,
	STEAM_ID,
	database,
	joins,
	post,
	providersOf,
	signInWithEmail,
	setAccountDataHandler,
	signUp,
	steamTrip,
	userIdOf,
	installAccountLinkingHarness,
} from "./account-linking-harness";

installAccountLinkingHarness();

test("two accounts that each have Steam are never joined", async () => {
	// One merc has email and Steam, the other Steam only.
	const emailCookie = await signUp("merc@example.com");
	await steamTrip(OTHER_STEAM_ID, { link: true, startCookie: emailCookie });
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;

	const added = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: PASSWORD },
		steamCookie
	);
	expect(added.status).toBe(409);

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});
	expect(linked.location).toBe("http://web.test/account?steam=other-steam");

	expect(joins).toHaveLength(0);
	expect(database.user).toHaveLength(2);
	expect(database.account).toHaveLength(3);
});

test("a Steam ID whose account has an email sign-in is not taken over", async () => {
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	const steamUserId = await userIdOf(steamCookie);
	await post(
		"/renown/add-email",
		{ email: "owner@example.com", password: PASSWORD },
		steamCookie
	);
	const emailCookie = await signUp("merc@example.com");

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=taken");
	expect(joins).toHaveLength(0);
	expect(database.user).toHaveLength(2);
	expect(providersOf(steamUserId)).toEqual(["credential", "steam"]);
});

test("a banned account is not joined", async () => {
	await steamTrip(STEAM_ID);
	const steamUser = database.user[0];
	if (steamUser) {
		steamUser.banned = true;
	}
	const emailCookie = await signUp("merc@example.com");

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=taken");
	expect(database.user).toHaveLength(2);
});

test("an account whose ban has ended is joined", async () => {
	await steamTrip(STEAM_ID);
	const steamUser = database.user[0];
	if (steamUser) {
		steamUser.banned = true;
		steamUser.banExpires = new Date(Date.now() - 60_000);
	}
	const emailCookie = await signUp("merc@example.com");

	const linked = await steamTrip(STEAM_ID, {
		link: true,
		startCookie: emailCookie,
	});

	expect(linked.location).toBe("http://web.test/account?steam=joined");
	expect(database.user).toHaveLength(1);
});

test("Steam connects only to the account that asked, while it is signed in", async () => {
	const emailCookie = await signUp("merc@example.com");
	const emailUserId = await userIdOf(emailCookie);
	const otherCookie = await signUp("other@example.com");
	const otherUserId = await userIdOf(otherCookie);

	const signedOut = await steamTrip(STEAM_ID, { link: true });
	expect(signedOut.location).toBe("http://web.test/login");

	const switched = await steamTrip(STEAM_ID, {
		link: true,
		returnCookie: otherCookie,
		startCookie: emailCookie,
	});
	expect(switched.location).toBe("http://web.test/account?steam=signin");

	const gone = await steamTrip(STEAM_ID, {
		link: true,
		returnCookie: "better-auth.session_token=forged",
		startCookie: emailCookie,
	});
	expect(gone.location).toBe("http://web.test/account?steam=signin");

	expect(providersOf(emailUserId)).toEqual(["credential"]);
	expect(providersOf(otherUserId)).toEqual(["credential"]);
	expect(database.user).toHaveLength(2);
});

test("accounts stay apart when the API cannot move their records", async () => {
	setAccountDataHandler(null);
	const emailCookie = await signUp("merc@example.com");
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;

	const added = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: PASSWORD },
		steamCookie
	);

	expect(added.status).toBe(503);
	expect(database.user).toHaveLength(2);
	expect(await userIdOf(emailCookie)).not.toBeNull();

	setAccountDataHandler({
		carryBan: () => Promise.resolve(),
		join: () => Promise.reject(new Error("database is down")),
		steamLinked: () => Promise.resolve(),
	});
	const failed = await post(
		"/renown/add-email",
		{ email: "merc@example.com", password: PASSWORD },
		steamCookie
	);
	expect(failed.status).toBe(500);
	expect(database.user).toHaveLength(2);
	expect((await signInWithEmail("merc@example.com")).status).toBe(200);
});

test("adding an email needs a session, a real address and a long enough password", async () => {
	const steamCookie = (await steamTrip(STEAM_ID)).sessionCookie;
	const body = { email: "merc@example.com", password: PASSWORD };

	expect((await post("/renown/add-email", body)).status).toBe(401);
	expect(
		(
			await post(
				"/renown/add-email",
				{ ...body, email: `steam-${OTHER_STEAM_ID}@renown.tf` },
				steamCookie
			)
		).status
	).toBe(400);
	expect(
		(
			await post(
				"/renown/add-email",
				{ ...body, password: "short" },
				steamCookie
			)
		).status
	).toBe(400);
	expect(
		(await post("/renown/add-email", { ...body, email: "nope" }, steamCookie))
			.status
	).toBe(400);
	expect(database.account).toHaveLength(1);
	expect(database.user[0]?.email).toBe(`steam-${STEAM_ID}@renown.tf`);
});

test("nobody signs up with the stand-in address of a Steam account", async () => {
	const response = await post("/sign-up/email", {
		email: `Steam-${STEAM_ID}@renown.tf`,
		name: "Impostor",
		password: PASSWORD,
	});

	expect(response.status).toBe(400);
	expect(database.user).toHaveLength(0);
});
