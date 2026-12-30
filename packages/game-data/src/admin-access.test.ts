import { describe, expect, test } from "bun:test";

import {
	ADMIN_AREAS,
	mayOpen,
	parseStaffMe,
	parseTeamAnswer,
	staffRoleOf,
} from "./admin-access";

describe("admin access", () => {
	test("an admin opens every area, a mod only Overview, Moderation, Players, Applications and Creators", () => {
		expect(ADMIN_AREAS.filter((area) => mayOpen("admin", area))).toEqual([
			...ADMIN_AREAS,
		]);
		expect(ADMIN_AREAS.filter((area) => mayOpen("mod", area))).toEqual([
			"overview",
			"moderation",
			"players",
			"applications",
			"creators",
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
					twoStep: false,
					userId: "a",
				},
			],
		});
	});

	test("a staff name with a chat colour tag reads without the tag", () => {
		expect(
			parseStaffMe({
				areas: ["overview"],
				id: "u1",
				name: "<#ef8141>Example Mod",
				role: "mod",
			})
		).toMatchObject({ name: "Example Mod" });
		const team = parseTeamAnswer({
			log: [
				{
					action: "grant_mod",
					at: "2026-12-01T12:00:00Z",
					by: { id: "a", name: "{red}Example Admin" },
					id: "1",
					target: { id: "b", name: "<#ef8141>Example Mod</#>" },
				},
			],
			members: [{ name: "<#EF8141>Example Mod", role: "mod", userId: "b" }],
		});
		expect(team).toMatchObject({
			log: [{ by: { name: "Example Admin" }, target: { name: "Example Mod" } }],
			members: [{ name: "Example Mod" }],
		});
	});
});
