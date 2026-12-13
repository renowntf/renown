import { describe, expect, test } from "bun:test";

import {
	commitUrl,
	dayVersion,
	isCommit,
	readBuildStamp,
	shortBuild,
} from "./build-stamp";

const SHA = "0123456789abcdef0123456789abcdef01234567";

describe("build stamp", () => {
	test("reads the commit and its time that git archive wrote", () => {
		expect(readBuildStamp(`${SHA} 1765584000\n`)).toEqual({
			commit: SHA,
			committedAt: new Date("2025-12-13T00:00:00Z"),
		});
	});

	test("a checkout keeps the placeholder: no commit", () => {
		expect(readBuildStamp("$Format:%H %ct$\n")).toBeNull();
		expect(readBuildStamp("")).toBeNull();
	});

	test("the version is the day in UTC", () => {
		expect(dayVersion(new Date("2026-12-13T01:30:00Z"))).toBe("2026.12.13");
		expect(dayVersion(new Date("2026-01-05T23:59:59Z"))).toBe("2026.01.05");
	});

	test("only a full commit links to GitHub", () => {
		expect(isCommit(SHA)).toBe(true);
		expect(isCommit("mj3k2x9abc12")).toBe(false);
		expect(isCommit(undefined)).toBe(false);
		expect(commitUrl(SHA)).toBe(
			`https://github.com/renowntf/renown/commit/${SHA}`
		);
		expect(commitUrl(null)).toBeNull();
		expect(shortBuild(SHA)).toBe("0123456");
	});
});
