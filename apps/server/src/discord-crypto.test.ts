import { describe, expect, test } from "bun:test";

import { LINK_CODE_TTL_MS, linkCodeId, newLinkCode } from "./discord/link-code";
import {
	discordPublicKey,
	SIGNATURE_MAX_SKEW_SECONDS,
	verifyDiscordRequest,
} from "./discord/signature";
import { discordKeyPair, signedHeaders } from "./test-helpers/discord-keys";

// The two checks the Discord link stands on: Discord's Ed25519 request
// signature, and the API's own signed one-time link code.

const NOW = Date.parse("2026-12-10T08:00:00.000Z");
const STAMP = String(NOW / 1000);
const SECRET = "example-secret-for-tests-only-0123456789abcdef";
const SHA256_HEX = /^[0-9a-f]{64}$/;

describe("Discord request signature", () => {
	const pair = discordKeyPair();
	const key = discordPublicKey(pair.publicHex);
	const body = '{"type":1}';

	function check(
		headers: { signature?: string; timestamp?: string },
		signedBody = body,
		now = NOW
	): boolean {
		if (!key) {
			throw new Error("The test key did not load");
		}
		return verifyDiscordRequest(
			key,
			{
				body: signedBody,
				signature: headers.signature,
				timestamp: headers.timestamp,
			},
			now
		);
	}

	const good = signedHeaders(pair.privateKey, body, STAMP);
	const signature = good["x-signature-ed25519"];

	test("a request Discord signed with the app's key checks out", () => {
		expect(key).not.toBeNull();
		expect(check({ signature, timestamp: STAMP })).toBe(true);
	});

	test("a changed body, a changed timestamp or another key does not", () => {
		expect(check({ signature, timestamp: STAMP }, '{"type":2}')).toBe(false);
		expect(check({ signature, timestamp: String(NOW / 1000 + 1) })).toBe(false);
		const other = discordKeyPair();
		const forged = signedHeaders(other.privateKey, body, STAMP)[
			"x-signature-ed25519"
		];
		expect(check({ signature: forged, timestamp: STAMP })).toBe(false);
	});

	test("an old or future timestamp is refused, even when signed", () => {
		const skew = (SIGNATURE_MAX_SKEW_SECONDS + 1) * 1000;
		const old = String((NOW - skew) / 1000);
		const oldSignature = signedHeaders(pair.privateKey, body, old)[
			"x-signature-ed25519"
		];
		expect(check({ signature: oldSignature, timestamp: old })).toBe(false);
		expect(check({ signature, timestamp: STAMP }, body, NOW + skew)).toBe(
			false
		);
	});

	test("missing or malformed headers are refused without a throw", () => {
		expect(check({})).toBe(false);
		expect(check({ signature })).toBe(false);
		expect(check({ timestamp: STAMP })).toBe(false);
		expect(check({ signature: "zz", timestamp: STAMP })).toBe(false);
		expect(check({ signature, timestamp: "yesterday" })).toBe(false);
		expect(check({ signature: "0".repeat(128), timestamp: STAMP })).toBe(false);
	});

	test("only a 64 hex character key loads", () => {
		expect(discordPublicKey("")).toBeNull();
		expect(discordPublicKey("abc")).toBeNull();
		expect(discordPublicKey(`${pair.publicHex}00`)).toBeNull();
	});
});

describe("Link code", () => {
	test("a code this API signed reads back as its stored id, which is not the code", () => {
		const { code, id } = newLinkCode(SECRET);
		expect(linkCodeId(SECRET, code)).toBe(id);
		expect(id).not.toContain(code.split(".")[0] ?? code);
		expect(id).toMatch(SHA256_HEX);
	});

	test("every code is new", () => {
		const codes = new Set(
			Array.from({ length: 50 }, () => newLinkCode(SECRET).code)
		);
		expect(codes.size).toBe(50);
	});

	test("a forged, altered or foreign code is refused", () => {
		const { code } = newLinkCode(SECRET);
		const [nonce, signature] = code.split(".");
		expect(
			linkCodeId("another-secret-0123456789abcdef0123456789", code)
		).toBeNull();
		expect(linkCodeId(SECRET, `${nonce}.${"A".repeat(22)}`)).toBeNull();
		const [other] = newLinkCode(SECRET).code.split(".");
		expect(linkCodeId(SECRET, `${other}.${signature}`)).toBeNull();
	});

	test("anything that is not a code is refused", () => {
		for (const value of [
			undefined,
			null,
			7,
			"",
			"abc",
			"a.b",
			`${"A".repeat(22)}.`,
		]) {
			expect(linkCodeId(SECRET, value)).toBeNull();
		}
	});

	test("a link page works for ten minutes", () => {
		expect(LINK_CODE_TTL_MS).toBe(600_000);
	});
});
