import { describe, expect, test } from "bun:test";

import {
	discordLabel,
	GONE,
	linkCodeFromHash,
	linkRefusal,
	parseCurrentLink,
	parseLinkPreview,
} from "./discord-link";
import { OFFLINE } from "./offline";

// The Discord link page's reads: the code from the address, the API's
// answers and its refusals. Example data only: the names and codes are made up.

const CODE = `${"a".repeat(22)}.${"B".repeat(21)}-`;

describe("linkCodeFromHash", () => {
	test("reads a code shaped as the API makes it, with or without the #", () => {
		expect(linkCodeFromHash(`#${CODE}`)).toBe(CODE);
		expect(linkCodeFromHash(CODE)).toBe(CODE);
	});

	test("anything else is no code", () => {
		for (const hash of [
			"",
			"#",
			"#76561198000000001",
			`#${CODE}x`,
			`#${CODE.replace(".", "")}`,
			`#${CODE.replace("a", "+")}`,
			`#${CODE}&steamId=76561198000000001`,
		]) {
			expect(linkCodeFromHash(hash)).toBeNull();
		}
	});
});

describe("parseLinkPreview", () => {
	test("reads the Discord account, the end, who the link replaces and whether Link was pressed", () => {
		expect(
			parseLinkPreview({
				askedByYou: true,
				discordHandle: "ada",
				discordName: "Ada on Discord",
				expiresAt: "2026-12-10T09:10:00.000Z",
				replaces: "Cid on Discord",
			})
		).toEqual({
			askedByYou: true,
			discordHandle: "ada",
			discordName: "Ada on Discord",
			expiresAt: new Date("2026-12-10T09:10:00.000Z"),
			replaces: "Cid on Discord",
		});
		// Without the newer fields: not asked, and no @ name.
		expect(
			parseLinkPreview({
				discordName: "Ada on Discord",
				expiresAt: "2026-12-10T09:10:00.000Z",
				replaces: null,
			})
		).toEqual({
			askedByYou: false,
			discordHandle: null,
			discordName: "Ada on Discord",
			expiresAt: new Date("2026-12-10T09:10:00.000Z"),
			replaces: null,
		});
		// Only a real true counts as pressed.
		expect(
			parseLinkPreview({
				askedByYou: "yes",
				discordName: "Ada",
				expiresAt: "2026-12-10T09:10:00.000Z",
			})?.askedByYou
		).toBe(false);
	});

	test("an answer without a name or a real time is none", () => {
		expect(parseLinkPreview(null)).toBeNull();
		expect(
			parseLinkPreview({
				discordName: " ",
				expiresAt: "2026-12-10T09:10:00.000Z",
			})
		).toBeNull();
		expect(
			parseLinkPreview({
				discordName: "Ada",
				expiresAt: "2026-02-30T09:10:00.000Z",
			})
		).toBeNull();
		expect(parseLinkPreview({ discordName: "Ada", expiresAt: 1 })).toBeNull();
	});
});

describe("parseCurrentLink", () => {
	test("a link, no link, or an answer the page does not know", () => {
		expect(
			parseCurrentLink({
				link: {
					discordName: "Ada on Discord",
					linkedAt: "2026-12-10T09:00:00.000Z",
				},
			})
		).toEqual({
			discordHandle: null,
			discordName: "Ada on Discord",
			linkedAt: new Date("2026-12-10T09:00:00.000Z"),
		});
		expect(
			parseCurrentLink({
				link: {
					discordHandle: "ada",
					discordName: "Ada on Discord",
					linkedAt: "2026-12-10T09:00:00.000Z",
				},
			})?.discordHandle
		).toBe("ada");
		expect(parseCurrentLink({ link: null })).toBeNull();
		expect(parseCurrentLink({})).toBeUndefined();
		expect(parseCurrentLink({ link: { discordName: "Ada" } })).toBeUndefined();
		expect(parseCurrentLink([])).toBeUndefined();
	});
});

describe("discordLabel", () => {
	test("the name, with the @ name when Discord gave one", () => {
		expect(
			discordLabel({ discordHandle: "ada", discordName: "Ada on Discord" })
		).toBe("Ada on Discord (@ada)");
		expect(
			discordLabel({ discordHandle: null, discordName: "Ada on Discord" })
		).toBe("Ada on Discord");
	});
});

describe("linkRefusal", () => {
	test("each status the API refuses with", () => {
		expect(linkRefusal(401, null)).toEqual({ kind: "guest" });
		expect(linkRefusal(404, null)).toEqual({ kind: "off" });
		expect(linkRefusal(409, { error: "Sign in with Steam" })).toEqual({
			kind: "no-steam",
		});
		expect(linkRefusal(410, { error: "Used." })).toEqual({
			kind: "gone",
			text: "Used.",
		});
		expect(linkRefusal(410, null)).toEqual({ kind: "gone", text: GONE });
		expect(linkRefusal(400, { error: "Not valid." })).toEqual({
			kind: "failed",
			text: "Not valid.",
		});
		expect(linkRefusal(503, "down")).toEqual({ kind: "failed", text: OFFLINE });
	});
});
