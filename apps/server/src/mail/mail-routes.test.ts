import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import {
	ada,
	ben,
	database,
	request,
	send,
	signIn,
	testEnv,
	useNotificationRoutes,
} from "../notifications-routes-harness";
import {
	readUnsubscribeToken,
	unsubscribeToken,
	unsubscribeUrl,
} from "./unsubscribe-link";

useNotificationRoutes();

const PATH = "/api/renown/notifications/mail";
const SETTINGS = "renown_mail_settings";

beforeEach(() => {
	testEnv.EMAIL_ENABLED = "true";
	testEnv.EMAIL_FROM = "Renown <no-reply@example.com>";
	testEnv.USESEND_API_KEY = "example-key";
	database.seed("user", [
		{ _id: ada.id, email: "ada@example.com", emailVerified: true },
		{ _id: ben.id, email: "ben@example.com", emailVerified: false },
	]);
});

afterAll(() => {
	testEnv.EMAIL_ENABLED = undefined;
	testEnv.EMAIL_FROM = undefined;
	testEnv.USESEND_API_KEY = undefined;
});

/** The path and query of a merc's link, as a mail holds it. */
function linkOf(merc: { id: string }): string {
	const url = new URL(
		unsubscribeUrl(
			{ apiUrl: testEnv.BETTER_AUTH_URL, secret: testEnv.BETTER_AUTH_SECRET },
			merc.id
		)
	);
	return `${url.pathname}${url.search}`;
}

function monthlyOf(merc: { id: string }): unknown {
	return database.documents(SETTINGS).find((stored) => stored._id === merc.id)
		?.monthly;
}

describe("the monthly report setting", () => {
	test("is not there while the server sends no mail", async () => {
		signIn(ada);
		for (const name of [
			"EMAIL_ENABLED",
			"EMAIL_FROM",
			"USESEND_API_KEY",
		] as const) {
			const value = testEnv[name];
			testEnv[name] = undefined;
			expect((await request(PATH)).status).toBe(404);
			const change = await send("POST", `${PATH}/settings`, { monthly: true });
			expect(change.status).toBe(404);
			const available = await request(`${PATH}/available`);
			expect(await available.json()).toEqual({ available: false });
			testEnv[name] = value;
		}
		expect(database.documents(SETTINGS)).toEqual([]);
		const available = await request(`${PATH}/available`);
		expect(await available.json()).toEqual({ available: true });
	});

	test("is for signed-in mercs and starts off", async () => {
		expect((await request(PATH)).status).toBe(401);
		signIn(ada);
		const response = await request(PATH);
		expect(await response.json()).toEqual({
			address: "confirmed",
			monthly: false,
			steam: true,
		});
		expect(response.headers.get("cache-control")).toContain("no-store");
	});

	test("turns on and off for the merc alone", async () => {
		signIn(ada);
		const on = await send("POST", `${PATH}/settings`, { monthly: true });
		expect(on.data.monthly).toBe(true);
		expect(database.documents(SETTINGS).map((stored) => stored._id)).toEqual([
			ada.id,
		]);
		const off = await send("POST", `${PATH}/settings`, { monthly: false });
		expect(off.data.monthly).toBe(false);
		expect(monthlyOf(ada)).toBe(false);
	});

	test("needs a confirmed address, but always turns off", async () => {
		signIn(ben);
		const answer = await request(PATH);
		expect(await answer.json()).toMatchObject({ address: "unconfirmed" });
		const on = await send("POST", `${PATH}/settings`, { monthly: true });
		expect(on.status).toBe(409);
		expect(monthlyOf(ben)).toBeUndefined();
		const off = await send("POST", `${PATH}/settings`, { monthly: false });
		expect(off.status).toBe(200);
	});

	test("an address Steam sign-in made up is none", async () => {
		database.seed("user", [
			{
				_id: ada.id,
				email: `steam-${ada.steamId}@renown.tf`,
				emailVerified: true,
			},
		]);
		signIn(ada);
		const answer = await request(PATH);
		expect(await answer.json()).toMatchObject({ address: "none" });
	});

	test("refuses anything else", async () => {
		signIn(ada);
		for (const body of [{}, { monthly: "yes" }, [], null]) {
			expect((await send("POST", `${PATH}/settings`, body)).status).toBe(400);
		}
	});
});

describe("the unsubscribe link", () => {
	beforeEach(() => {
		database.seed(SETTINGS, [
			{ _id: ada.id, changedAt: new Date(0), monthly: true },
			{ _id: ben.id, changedAt: new Date(0), monthly: true },
		]);
	});

	test("opening it only asks", async () => {
		const page = await request(linkOf(ada));
		expect(page.status).toBe(200);
		expect(page.headers.get("content-type")).toContain("text/html");
		expect(await page.text()).toContain('<form method="post">');
		expect(monthlyOf(ada)).toBe(true);
	});

	test("one click turns it off, signed out and from a mail app's page", async () => {
		const click = () =>
			request(linkOf(ada), {
				body: "List-Unsubscribe=One-Click",
				headers: {
					"content-type": "application/x-www-form-urlencoded",
					origin: "https://mail.example.com",
				},
				method: "POST",
			});
		expect((await click()).status).toBe(200);
		expect((await click()).status).toBe(200);
		expect(monthlyOf(ada)).toBe(false);
		expect(monthlyOf(ben)).toBe(true);
	});

	test("still works after the server stopped sending mail", async () => {
		testEnv.USESEND_API_KEY = undefined;
		await request(linkOf(ada), { method: "POST" });
		expect(monthlyOf(ada)).toBe(false);
	});

	test("a changed link does nothing", async () => {
		const forged = `${ben.id}.${linkOf(ada).split(".").at(-1)}`;
		for (const token of [forged, ben.id, "", "."]) {
			const path = `${PATH}/unsubscribe?token=${encodeURIComponent(token)}`;
			expect((await request(path)).status).toBe(400);
			expect((await request(path, { method: "POST" })).status).toBe(400);
		}
		expect(monthlyOf(ben)).toBe(true);
	});

	test("a token is good for the secret that signed it only", () => {
		const token = unsubscribeToken("example-secret-one", ada.id);
		expect(readUnsubscribeToken("example-secret-one", token)).toBe(ada.id);
		expect(readUnsubscribeToken("example-secret-two", token)).toBeNull();
	});
});
