import { describe, expect, test } from "bun:test";

import { REQUIRED, steamBotConfig } from "./config";
import {
	ASK_PLACE,
	ASK_TEXT,
	CANCELLED,
	converse,
	DRAFT_MS,
	HELP,
	parseCommand,
	parsePlace,
	REPLY_USAGE,
	TOO_SHORT,
} from "./parse";

// The Steam bot's message parsing and guided report. Example text only.

describe("parseCommand", () => {
	test("reads the commands, in any case and with a ! or / in front", () => {
		expect(parseCommand("report The tank clipped")).toEqual({
			kind: "report",
			text: "The tank clipped",
		});
		expect(parseCommand("  !REPORT  ")).toEqual({ kind: "report", text: null });
		expect(parseCommand("/tickets")).toEqual({ kind: "tickets" });
		expect(parseCommand("status")).toEqual({ kind: "tickets" });
		expect(parseCommand("cancel")).toEqual({ kind: "cancel" });
		expect(parseCommand("reply #1042 Still broken")).toEqual({
			kind: "reply",
			number: 1042,
			text: "Still broken",
		});
		expect(parseCommand("reply 1042")).toEqual({ kind: "replyUsage" });
		expect(parseCommand("reply soon please")).toEqual({ kind: "replyUsage" });
		expect(parseCommand("hello")).toEqual({ kind: "help" });
	});

	test("drops control characters", () => {
		expect(parseCommand("report a\u0000b\u0007c")).toEqual({
			kind: "report",
			text: "abc",
		});
	});
});

describe("parsePlace", () => {
	test("finds the map and the server in either order", () => {
		expect(parsePlace("Singapore Missions, mvm_decoy")).toEqual({
			map: "mvm_decoy",
			server: "Singapore Missions",
		});
		expect(parsePlace("MVM_Rottenburg on Example Server")).toEqual({
			map: "mvm_rottenburg",
			server: "Example Server",
		});
		expect(parsePlace("Example Server")).toEqual({
			map: null,
			server: "Example Server",
		});
	});

	test("skip names nothing, so the API fills in the last match", () => {
		expect(parsePlace("skip")).toEqual({ map: null, server: null });
		expect(parsePlace("")).toEqual({ map: null, server: null });
	});
});

describe("converse", () => {
	const now = 1_000_000;

	test("report with text opens a ticket at once", () => {
		expect(converse(null, "report Lag on wave 3", now)).toEqual({
			kind: "open",
			place: { map: null, server: null },
			text: "Lag on wave 3",
		});
		expect(converse(null, "report ok", now)).toMatchObject({ text: TOO_SHORT });
	});

	test("report alone asks what happened, then where, then opens", () => {
		const first = converse(null, "report", now);
		expect(first).toEqual({
			draft: { at: now, step: "text" },
			kind: "say",
			text: ASK_TEXT,
		});
		if (first.kind !== "say" || !first.draft) {
			throw new Error("expected a draft");
		}
		expect(converse(first.draft, "no", now + 1)).toMatchObject({ text: TOO_SHORT });
		const second = converse(first.draft, "The bomb reset at the hatch", now + 1);
		expect(second).toMatchObject({ kind: "say", text: ASK_PLACE });
		if (second.kind !== "say" || !second.draft) {
			throw new Error("expected a draft");
		}
		expect(converse(second.draft, "Example Server, mvm_decoy", now + 2)).toEqual({
			kind: "open",
			place: { map: "mvm_decoy", server: "Example Server" },
			text: "The bomb reset at the hatch",
		});
	});

	test("cancel drops a report in progress; an old one is forgotten", () => {
		const draft = { at: now, step: "text" } as const;
		expect(converse(draft, "cancel", now + 1)).toEqual({
			draft: null,
			kind: "say",
			text: CANCELLED,
		});
		expect(converse(draft, "hello", now + DRAFT_MS)).toEqual({
			draft: null,
			kind: "say",
			text: HELP,
		});
	});

	test("tickets and reply work at any time", () => {
		expect(converse(null, "tickets", now)).toEqual({ kind: "tickets" });
		expect(converse(null, "reply 1042 It happened again", now)).toEqual({
			kind: "reply",
			number: 1042,
			text: "It happened again",
		});
		expect(converse(null, "reply", now)).toMatchObject({ text: REPLY_USAGE });
	});
});

describe("steamBotConfig", () => {
	const full = {
		RENOWN_API_URL: "http://server:3000/",
		RENOWN_BOT_API_TOKEN: "example-token",
		STEAM_BOT_ACCOUNT: "example_account",
		STEAM_BOT_PASSWORD: "example-password",
		STEAM_BOT_SHARED_SECRET: "ZXhhbXBsZXNlY3JldA==",
	};

	test("names what is missing, never a value", () => {
		const result = steamBotConfig({});
		expect("missing" in result && result.missing).toEqual([...REQUIRED]);
		const partial = steamBotConfig({ ...full, STEAM_BOT_PASSWORD: " " });
		expect("problem" in partial && partial.problem).toBe(
			"not configured: STEAM_BOT_PASSWORD not set"
		);
		expect(JSON.stringify(partial)).not.toContain("example-token");
	});

	test("takes a full set and trims the API address", () => {
		const result = steamBotConfig(full);
		expect("config" in result && result.config.apiUrl).toBe("http://server:3000");
		expect("config" in result && result.config.siteUrl).toBe("https://renown.tf");
		expect(
			"problem" in steamBotConfig({ ...full, STEAM_BOT_SHARED_SECRET: "not base64!" })
		).toBe(true);
	});
});
