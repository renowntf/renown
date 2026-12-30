import { describe, expect, test } from "bun:test";

import { staffMayChange } from "./staff";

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
