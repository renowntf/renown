import { describe, expect, test } from "bun:test";
import { areasOf, type StaffMe } from "@renown/game-data";

import {
	ADMIN_GROUPS,
	areaHref,
	groupsFor,
	mayOpenPage,
	pageAt,
} from "./admin-pages";

const staff = (role: StaffMe["role"]): StaffMe => ({
	areas: [...areasOf(role)],
	id: role,
	name: role,
	role,
});

describe("The admin portal's pages", () => {
	test("each address finds its page, the deepest match first", () => {
		expect(pageAt("/admin")?.id).toBe("overview");
		expect(pageAt("/admin/")?.id).toBe("overview");
		expect(pageAt("/admin/moderation")?.id).toBe("reports");
		expect(pageAt("/admin/moderation/muted")?.id).toBe("muted");
		expect(pageAt("/admin/moderation/log")?.id).toBe("log");
		expect(pageAt("/admin/moderation/trace")?.id).toBe("trace");
		expect(pageAt("/admin/season")?.id).toBe("season");
		expect(pageAt("/admin/season/playlists")?.id).toBe("playlists");
		expect(pageAt("/admin/season/maps")?.id).toBe("maps");
		expect(pageAt("/admin/season/missions")?.id).toBe("missions");
		expect(pageAt("/admin/season/announcements")?.id).toBe("announcements");
		expect(pageAt("/admin/applications")?.id).toBe("applications");
		expect(pageAt("/admin/applications/limits")?.id).toBe("application-limits");
		expect(pageAt("/admin/creators")?.id).toBe("creators");
		expect(pageAt("/admin/support")?.id).toBe("tickets");
		expect(pageAt("/admin/support/12")?.id).toBe("tickets");
		expect(pageAt("/admin/team")?.id).toBe("team");
		expect(pageAt("/admin/servers")?.id).toBe("servers");
		expect(pageAt("/admin/servers/staff")?.id).toBe("bans");
		expect(pageAt("/")).toBeNull();
		expect(pageAt("/administrator")).toBeNull();
	});

	test("a mod sees only the areas mods work in", () => {
		const mod = staff("mod");
		expect(groupsFor(mod).map((group) => group.area)).toEqual([
			"overview",
			"moderation",
			"players",
			"applications",
			"creators",
		]);
		const pages = ADMIN_GROUPS.flatMap((group) => group.pages);
		for (const page of pages) {
			expect(mayOpenPage(mod, page)).toBe(
				[
					"overview",
					"moderation",
					"players",
					"applications",
					"creators",
				].includes(page.area)
			);
		}
	});

	test("an admin sees every group; no session sees none", () => {
		const admin = staff("admin");
		expect(groupsFor(admin)).toHaveLength(ADMIN_GROUPS.length);
		for (const page of ADMIN_GROUPS.flatMap((group) => group.pages)) {
			expect(mayOpenPage(admin, page)).toBe(true);
			expect(mayOpenPage(null, page)).toBe(false);
		}
	});

	test("only the areas for admins stand under Admins only", () => {
		const open = groupsFor(staff("mod")).map((group) => group.area);
		for (const group of ADMIN_GROUPS) {
			expect(group.adminsOnly).toBe(!open.includes(group.area));
		}
	});

	test("an area opens on its first page, its own address", () => {
		for (const group of ADMIN_GROUPS) {
			expect(pageAt(areaHref(group))?.id).toBe(group.pages[0]?.id as never);
		}
	});

	test("every page lives under /admin, once", () => {
		const hrefs = ADMIN_GROUPS.flatMap((group) =>
			group.pages.map((page) => page.href)
		);
		expect(new Set(hrefs).size).toBe(hrefs.length);
		for (const href of hrefs) {
			expect(href === "/admin" || href.startsWith("/admin/")).toBe(true);
		}
	});
});
