import { describe, expect, test } from "bun:test";
import { areasOf, type StaffMe } from "@renown/game-data";

import { ADMIN_GROUPS, groupsFor, mayOpenPage, pageAt } from "./admin-pages";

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
		expect(pageAt("/admin/moderation")?.id).toBe("chat");
		expect(pageAt("/admin/moderation/trace")?.id).toBe("trace");
		expect(pageAt("/admin/season/pools")?.id).toBe("pools");
		expect(pageAt("/admin/team")?.id).toBe("team");
		expect(pageAt("/admin/servers")?.id).toBe("servers");
		expect(pageAt("/admin/servers/staff")?.id).toBe("bans");
		expect(pageAt("/")).toBeNull();
		expect(pageAt("/administrator")).toBeNull();
	});

	test("a mod sees Overview, Moderation and Players only", () => {
		const mod = staff("mod");
		expect(groupsFor(mod).map((group) => group.area)).toEqual([
			"overview",
			"moderation",
			"players",
		]);
		const pages = ADMIN_GROUPS.flatMap((group) => group.pages);
		for (const page of pages) {
			expect(mayOpenPage(mod, page)).toBe(
				["overview", "moderation", "players"].includes(page.area)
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
