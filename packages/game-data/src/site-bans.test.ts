import { describe, expect, test } from "bun:test";

import { isBannedNow } from "./site-bans";

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const HOUR = 3_600_000;

describe("isBannedNow", () => {
	test("a ban without an end stands", () => {
		expect(isBannedNow({ banned: true }, NOW)).toBe(true);
		expect(isBannedNow({ banExpires: null, banned: true }, NOW)).toBe(true);
	});

	test("a timed ban stands until its end", () => {
		const ban = { banExpires: new Date(NOW), banned: true };
		expect(isBannedNow(ban, NOW - 1)).toBe(true);
		expect(isBannedNow(ban, new Date(NOW - 1))).toBe(true);
		expect(isBannedNow(ban, NOW)).toBe(false);
		expect(isBannedNow(ban, new Date(NOW + HOUR))).toBe(false);
	});

	test("reads an end sent as text or as a number", () => {
		const ends = new Date(NOW).toISOString();
		for (const banExpires of [ends, NOW]) {
			expect(isBannedNow({ banExpires, banned: true }, NOW - 1)).toBe(true);
			expect(isBannedNow({ banExpires, banned: true }, NOW + 1)).toBe(false);
		}
		expect(isBannedNow({ banExpires: "soon", banned: true }, NOW)).toBe(true);
	});

	test("an account that is not banned, or no account, is not", () => {
		const banExpires = new Date(NOW + HOUR);
		expect(isBannedNow({ banExpires, banned: false }, NOW)).toBe(false);
		expect(isBannedNow({}, NOW)).toBe(false);
		expect(isBannedNow(null, NOW)).toBe(false);
	});
});
