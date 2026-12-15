import { describe, expect, test } from "bun:test";

import {
	ADMIN_AREAS,
	mayOpen,
	parseStaffMe,
	parseTeamAnswer,
	staffRoleOf,
} from "./admin-access";

describe("admin access", () => {
	test("an admin opens every area, a mod only Overview, Moderation and Players", () => {
		expect(ADMIN_AREAS.filter((area) => mayOpen("admin", area))).toEqual([
			...ADMIN_AREAS,
		]);
		expect(ADMIN_AREAS.filter((area) => mayOpen("mod", area))).toEqual([
			"overview",
			"moderation",
			"players",
		]);
		expect(ADMIN_AREAS.some((area) => mayOpen(null, area))).toBe(false);
	});

	test("only admin and mod are staff roles", () => {
		expect(["admin", "mod", "user", "owner", null].map(staffRoleOf)).toEqual([
			"admin",
			"mod",
			null,
			null,
			null,
		]);
	});

	test("a staff answer never opens more than its role allows", () => {
		expect(
			parseStaffMe({
				areas: ["team", "overview", "season"],
				id: "u1",
				name: "Example Mod",
				role: "mod",
			})
		).toEqual({
			areas: ["overview"],
			id: "u1",
			name: "Example Mod",
			role: "mod",
		});
		expect(parseStaffMe({ areas: [], id: "u1", role: "user" })).toBeNull();
	});

	test("the team answer drops entries it cannot read", () => {
		expect(
			parseTeamAnswer({
				log: [{ action: "make_admin", at: "x", by: {}, id: "1", target: {} }],
				members: [
					{ name: "Example Admin", role: "admin", userId: "a" },
					{ name: "Example Merc", role: "user", userId: "b" },
				],
			})
		).toEqual({
			log: [],
			members: [
				{
					image: null,
					name: "Example Admin",
					role: "admin",
					steamId: null,
					userId: "a",
				},
			],
		});
	});
});
