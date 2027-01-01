import { describe, expect, test } from "bun:test";

import {
	type LinkedAccounts,
	linkOutcomeNote,
	parseLinkedAccounts,
	parsePublicLinks,
	shownProviders,
	startLink,
	unlinkOutcomeNote,
} from "./account-links";

// Example data only: the names below are made up.

const NONE: LinkedAccounts = {
	discord: null,
	discordBot: false,
	discordInstallUrl: null,
	github: null,
	linkable: { discord: false, github: false },
	steam: true,
};

describe("Linked accounts on the account page", () => {
	test("a row shows only when it is linked or a Link can work", () => {
		expect(shownProviders(NONE)).toEqual([]);
		expect(shownProviders({ ...NONE, discordBot: true })).toEqual(["discord"]);
		expect(
			shownProviders({ ...NONE, linkable: { discord: false, github: true } })
		).toEqual(["github"]);
		expect(
			shownProviders({
				...NONE,
				github: { contributor: true, login: "example-ada" },
			})
		).toEqual(["github"]);
	});

	test("reads the API's answer, and nothing from a broken one", () => {
		expect(parseLinkedAccounts(null)).toBeNull();
		expect(parseLinkedAccounts({ github: null })).toBeNull();
		expect(
			parseLinkedAccounts({
				discord: { name: " Ada " },
				discordBot: true,
				discordInstallUrl:
					"https://discord.com/oauth2/authorize?client_id=1&integration_type=1",
				github: { contributor: true, login: "example-ada" },
				linkable: { discord: true, github: "yes" },
				steam: true,
			})
		).toEqual({
			discord: { name: "Ada" },
			discordBot: true,
			discordInstallUrl:
				"https://discord.com/oauth2/authorize?client_id=1&integration_type=1",
			github: { contributor: true, login: "example-ada" },
			linkable: { discord: true, github: false },
			steam: true,
		});
	});

	test("an install link from anywhere but Discord is dropped", () => {
		expect(
			parseLinkedAccounts({
				discordInstallUrl: "https://example.com/oauth2/authorize?x=1",
				steam: true,
			})?.discordInstallUrl
		).toBeNull();
	});

	test("the profile shows a GitHub name only, never a Discord one", () => {
		expect(parsePublicLinks(undefined)).toEqual({ github: null });
		expect(
			parsePublicLinks({
				discord: { name: "Ada" },
				github: { login: "example-bea" },
			})
		).toEqual({ github: { contributor: false, login: "example-bea" } });
	});

	test("words how a link round trip went", () => {
		expect(linkOutcomeNote(null, null)).toBeNull();
		expect(linkOutcomeNote("twitter", null)).toBeNull();
		expect(linkOutcomeNote("github", null)).toEqual({
			good: true,
			text: "GitHub is linked to your account.",
		});
		expect(linkOutcomeNote("discord", "access_denied")?.text).toBe(
			"Linking Discord was cancelled."
		);
		expect(
			linkOutcomeNote("github", "account_already_linked_to_different_user")
		).toEqual({
			good: false,
			text: "That GitHub account is linked to another Renown account.",
		});
		expect(linkOutcomeNote("github", "invalid_code")?.good).toBe(false);
	});

	test("an unlink whose answer got lost is judged by what is there", () => {
		const linked = { ...NONE, discord: { name: "Ada" } };
		const gone = { good: true, text: "Discord is unlinked." };
		const stays = {
			good: false,
			text: "Discord did not unlink. Try again.",
		};
		expect(unlinkOutcomeNote("discord", true, null)).toEqual(gone);
		expect(unlinkOutcomeNote("discord", false, NONE)).toEqual(gone);
		expect(unlinkOutcomeNote("discord", false, linked)).toEqual(stays);
		expect(unlinkOutcomeNote("discord", false, null)).toEqual(stays);
	});

	test("a link that did not start says so, also without a connection", async () => {
		expect(
			await startLink("github", () => Promise.resolve({ error: null }))
		).toBeNull();
		expect(
			await startLink("github", () =>
				Promise.resolve({ error: { message: "Provider not found" } })
			)
		).toEqual({ good: false, text: "Provider not found" });
		expect(
			await startLink("github", () => Promise.reject(new TypeError("offline")))
		).toEqual({ good: false, text: "GitHub did not link. Try again." });
	});
});
