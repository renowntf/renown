// The account's own time zone: kept, cleared, and never a made-up one.

import { expect, test } from "bun:test";
import {
	database,
	get,
	installAccountLinkingHarness,
	PASSWORD,
	post,
	signUp,
} from "./account-linking-harness";

installAccountLinkingHarness();

async function zoneOf(cookie: string) {
	const answer = (await (await get("/get-session", cookie)).json()) as {
		user?: { timeZone?: string | null };
	} | null;
	return answer?.user?.timeZone ?? null;
}

test("an account keeps the zone it picks, and Auto clears it", async () => {
	const cookie = await signUp("merc@example.com");
	expect(await zoneOf(cookie)).toBeNull();

	const picked = await post(
		"/update-user",
		{ timeZone: "Asia/Singapore" },
		cookie
	);
	expect(picked.status).toBe(200);
	expect(await zoneOf(cookie)).toBe("Asia/Singapore");

	const auto = await post("/update-user", { timeZone: null }, cookie);
	expect(auto.status).toBe(200);
	expect(await zoneOf(cookie)).toBeNull();
});

test("a zone that does not exist is refused", async () => {
	const cookie = await signUp("merc@example.com");
	const answer = await post("/update-user", { timeZone: "Mars/Base" }, cookie);
	expect(answer.status).toBe(400);
	expect(await zoneOf(cookie)).toBeNull();
});

test("an account changes its time zone and nothing else about itself", async () => {
	const cookie = await signUp("merc@example.com");
	for (const body of [
		{ name: "Somebody else" },
		{ name: "" },
		{ image: "https://example.com/picture.png" },
		{ name: "Somebody else", timeZone: "Asia/Singapore" },
	]) {
		expect((await post("/update-user", body, cookie)).status).toBe(400);
	}
	expect(database.user[0]).toMatchObject({ name: "Recruit" });
	expect(database.user[0]?.image ?? null).toBeNull();
	expect(await zoneOf(cookie)).toBeNull();
});

test("a new account gets a readable name and no picture", async () => {
	const join = (fields: Record<string, unknown>) =>
		post("/sign-up/email", {
			email: "merc@example.com",
			password: PASSWORD,
			...fields,
		});
	for (const name of ["", "   ", "x", "x".repeat(33), undefined, 7]) {
		expect((await join({ name })).status).toBe(400);
	}
	const withPicture = { image: "https://example.com/a.png", name: "Recruit" };
	expect((await join(withPicture)).status).toBe(400);
	expect(database.user).toHaveLength(0);

	expect((await join({ name: "  Example \u0001 Merc " })).status).toBe(200);
	expect(database.user[0]).toMatchObject({
		email: "merc@example.com",
		name: "Example Merc",
	});
});
