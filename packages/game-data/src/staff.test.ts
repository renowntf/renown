import { describe, expect, test } from "bun:test";

import { STAFF_STEAM_ID, staffMayChange } from "./staff";

describe("Staff: the Steam ID", () => {
	test("old and new personal accounts are taken, other numbers are not", () => {
		expect(STAFF_STEAM_ID.test("76561198000000001")).toBe(true);
		expect(STAFF_STEAM_ID.test("76561200000000001")).toBe(true);
		expect(STAFF_STEAM_ID.test("76561210000000001")).toBe(false);
		expect(STAFF_STEAM_ID.test("7656120000000001")).toBe(false);
	});
});

describe("Staff: who changes whom", () => {
	const owner = { flags: "z", role: "owner" } as const;
	const admin = { flags: "bcdefgjk", role: "admin" } as const;
	const moderator = { flags: "bcejk", role: "moderator" } as const;

	test("an owner changes anyone", () => {
		for (const target of [owner, admin, { ...admin, siteAdmin: true }]) {
			expect(staffMayChange(owner, target)).toBe(true);
		}
	});

	test("an admin changes everyone but owners, root and site admins", () => {
		expect(staffMayChange(admin, admin)).toBe(true);
		expect(staffMayChange(admin, { ...moderator, siteAdmin: false })).toBe(
			true
		);
		expect(staffMayChange(admin, owner)).toBe(false);
		expect(staffMayChange(admin, { ...moderator, flags: "z" })).toBe(false);
		expect(staffMayChange(admin, { ...moderator, siteAdmin: true })).toBe(
			false
		);
	});

	test("a moderator changes nobody", () => {
		expect(staffMayChange(moderator, moderator)).toBe(false);
	});
});
