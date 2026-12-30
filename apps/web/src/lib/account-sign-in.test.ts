import { describe, expect, test } from "bun:test";

import {
	addEmailDoneLine,
	confirmedNote,
	isStandInEmail,
	signInMethods,
	steamOutcomeNote,
} from "./account-sign-in";

describe("sign-in methods", () => {
	test("an email account has no Steam yet", () => {
		expect(
			signInMethods([{ accountId: "user-1", providerId: "credential" }])
		).toEqual({ email: true, steamId: null });
	});

	test("a Steam account has no email yet", () => {
		expect(
			signInMethods([{ accountId: "76561198000000001", providerId: "steam" }])
		).toEqual({ email: false, steamId: "76561198000000001" });
	});

	test("a joined account has both", () => {
		expect(
			signInMethods([
				{ accountId: "76561198000000001", providerId: "steam" },
				{ accountId: "user-1", providerId: "credential" },
			])
		).toEqual({ email: true, steamId: "76561198000000001" });
	});

	test("no rows, no methods", () => {
		expect(signInMethods([])).toEqual({ email: false, steamId: null });
	});
});

describe("stand-in email", () => {
	test("the made-up address of a Steam account is not a mailbox", () => {
		expect(isStandInEmail("steam-76561198000000001@renown.tf")).toBe(true);
		expect(isStandInEmail(" STEAM-76561198000000001@Renown.tf ")).toBe(true);
	});

	test("a real address is one, also on the same domain", () => {
		expect(isStandInEmail("scout@example.com")).toBe(false);
		expect(isStandInEmail("steam@renown.tf")).toBe(false);
		expect(isStandInEmail("steam-abc@renown.tf")).toBe(false);
	});
});

describe("the answer of a confirm link", () => {
	test("says the email is confirmed, or that the link is too old", () => {
		expect(confirmedNote("1", null)?.good).toBe(true);
		expect(confirmedNote("1", "TOKEN_EXPIRED")?.good).toBe(false);
	});

	test("anything else in the address shows nothing", () => {
		expect(confirmedNote(null, "TOKEN_EXPIRED")).toBeNull();
		expect(confirmedNote("yes", null)).toBeNull();
	});
});

describe("the answer after connecting Steam", () => {
	test("every answer the API sends has its words", () => {
		for (const outcome of ["connected", "joined", "already"]) {
			expect(steamOutcomeNote(outcome)?.good).toBe(true);
		}
		for (const outcome of [
			"banned",
			"other-steam",
			"taken",
			"signin",
			"confirm",
			"expired",
			"failed",
			"unreachable",
		]) {
			expect(steamOutcomeNote(outcome)?.good).toBe(false);
		}
	});

	test("anything else in the address shows nothing", () => {
		expect(steamOutcomeNote(undefined)).toBeNull();
		expect(steamOutcomeNote(["connected"])).toBeNull();
		expect(steamOutcomeNote("toString")).toBeNull();
		expect(steamOutcomeNote("<b>hi</b>")).toBeNull();
	});

	test("a banned account is told so, with the report as the way on", () => {
		const note = steamOutcomeNote("banned");
		expect(note?.text).toContain("is banned");
		expect(note?.text).toContain("send a report");
		expect(note?.report).toBe(true);
		// Trying again helps with every other answer, so those show no report.
		expect(steamOutcomeNote("failed")?.report).toBeUndefined();
	});

	test("a late answer fits a merc who is signed in and connects Steam", () => {
		const text = steamOutcomeNote("expired")?.text;
		expect(text).toContain("took too long");
		expect(text).not.toContain("Sign in");
	});

	test("a join says to turn notifications on again", () => {
		expect(steamOutcomeNote("joined")?.text).toContain(
			"notifications, turn them on again"
		);
	});

	test("a join says the two accounts are one", () => {
		expect(addEmailDoneLine(true)).toContain("now one");
		expect(addEmailDoneLine(false)).toContain("Email added");
	});
});
