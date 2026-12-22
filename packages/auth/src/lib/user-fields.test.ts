// The account's own time zone: kept, cleared, and never a made-up one.

import { expect, test } from "bun:test";
import {
	get,
	installAccountLinkingHarness,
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
