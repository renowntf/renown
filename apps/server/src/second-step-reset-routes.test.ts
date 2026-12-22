import { afterEach, describe, expect, test } from "bun:test";
import { CONFIRM_ONCE_MS, confirmActions } from "@renown/game-data";

import {
	ada,
	admin,
	advance,
	ben,
	database,
	mod,
	request,
	START,
	send,
	useChatRoutes,
} from "./chat-routes-harness";
import {
	addRow,
	clearNotice,
	seedApp,
	seedConfirmation,
	seedPasskey,
	setNotice,
	signInStaff,
	stepLog,
} from "./test-helpers/staff-session";

// Role changes and two-step resets: they ask every time, each confirmation
// counts for one action once, and a reset signs the person out everywhere.
// Example data only: every name and Steam ID is made up.

useChatRoutes();
afterEach(clearNotice);

function seedUsers(): void {
	database.seed("user", [
		{ _id: admin.id, name: admin.name, role: "admin" },
		{ _id: mod.id, name: mod.name, role: "mod", twoFactorEnabled: true },
		{ _id: ada.id, name: ada.name, role: "user" },
		{ _id: ben.id, name: ben.name, role: "user" },
	]);
	seedApp(admin.id);
	signInStaff("admin", new Date(START));
}

const roleOf = (id: string) =>
	database.documents("user").find((user) => user._id === id)?.role;

const makeMod = (userId: string) =>
	send("POST", `/api/renown/admin/team/${userId}/role`, { role: "mod" });

const reset = (userId: string, reason: unknown = "Lost their phone") =>
	send("POST", `/api/renown/admin/team/${userId}/second-step/reset`, {
		reason,
	});

describe("Second step: role changes", () => {
	test("ask every time, right after another confirmation too", async () => {
		seedUsers();
		const asked = await makeMod(ada.id);
		expect(asked.response.status).toBe(403);
		expect(asked.data).toEqual({
			action: `role:${ada.id}`,
			code: "confirm_it_is_you",
			error: "Confirm it's you to do this",
		});

		seedConfirmation(admin.id, confirmActions.role(ada.id), new Date(START));
		expect((await makeMod(ben.id)).response.status).toBe(403);
		expect((await makeMod(ada.id)).response.status).toBe(200);
		expect(roleOf(ada.id)).toBe("mod");
		expect(roleOf(ben.id)).toBe("user");
		const back = await send("POST", `/api/renown/admin/team/${ada.id}/role`, {
			role: null,
		});
		expect(back.data.code).toBe("confirm_it_is_you");
		expect(roleOf(ada.id)).toBe("mod");
		expect(stepLog()).toEqual([`confirmed role:${ada.id}`]);
	});

	test("a confirmation runs out after two minutes", async () => {
		seedUsers();
		seedConfirmation(admin.id, confirmActions.role(ada.id), new Date(START));
		advance(CONFIRM_ONCE_MS + 1);
		expect((await makeMod(ada.id)).response.status).toBe(403);
	});

	test("two requests at once can't share one confirmation", async () => {
		seedUsers();
		seedConfirmation(admin.id, confirmActions.role(ada.id), new Date(START));
		const both = await Promise.all([makeMod(ada.id), makeMod(ada.id)]);
		expect(both.map(({ response }) => response.status).sort()).toEqual([
			200, 403,
		]);
	});

	test("during the notice an admin with nothing set up can't change roles", async () => {
		seedUsers();
		database.clear("twoFactor");
		signInStaff("admin");
		setNotice(START - 1, START + 86_400_000);
		expect((await makeMod(ada.id)).data.code).toBe("second_step_setup");
	});

	test("game server admins ask every time too", async () => {
		seedUsers();
		const path = `/api/renown/admin/staff/admins/${ada.steamId}`;
		const asked = await send("DELETE", path);
		expect(asked.data).toMatchObject({
			action: confirmActions.serverAdmin(ada.steamId),
			code: "confirm_it_is_you",
		});
		seedConfirmation(
			admin.id,
			confirmActions.serverAdmin(ada.steamId),
			new Date(START)
		);
		expect((await send("DELETE", path)).response.status).toBe(404);
	});
});

describe("Second step: a reset for a lost device", () => {
	function seedReset(): void {
		seedUsers();
		seedApp(mod.id);
		seedPasskey(mod.id);
		seedConfirmation(admin.id, confirmActions.reset(mod.id), new Date(START));
		addRow("session", { _id: "mod-phone", userId: mod.id });
		addRow("session", { _id: "mod-pc", userId: mod.id });
	}

	test("takes everything away, signs out everywhere, logs why and tells them", async () => {
		seedReset();
		const done = await reset(mod.id);
		expect(done.response.status).toBe(200);
		expect(done.data.entry).toMatchObject({
			action: "reset_two_step",
			by: { id: admin.id },
			reason: "Lost their phone",
			target: { id: mod.id },
		});
		const owners = (name: string) =>
			database.documents(name).map((row) => row.userId);
		expect(owners("twoFactor")).toEqual([admin.id]);
		expect(owners("passkey")).toEqual([]);
		expect(owners("session")).toEqual([admin.id]);
		const user = database.documents("user").find((row) => row._id === mod.id);
		expect(user?.twoFactorEnabled).toBe(false);
		expect(stepLog()).toEqual([`confirmed reset:${mod.id}`, "reset null"]);
		const [told] = database.documents("renown_notifications");
		expect(told).toMatchObject({
			link: "/account/security",
			steamId: mod.steamId,
		});

		const team = (await (await request("/api/renown/admin/team")).json()) as {
			members: { twoStep: boolean; userId: string }[];
		};
		expect(
			team.members.map(({ twoStep, userId }) => `${userId} ${twoStep}`).sort()
		).toEqual([`${admin.id} true`, `${mod.id} false`]);
	});

	test("asks first, and needs a reason", async () => {
		seedReset();
		expect((await reset(mod.id, "")).response.status).toBe(400);
		database.clear("session");
		const asked = await reset(mod.id);
		expect(asked.data).toMatchObject({ action: `reset:${mod.id}` });
		expect(database.documents("twoFactor")).toHaveLength(2);
		expect(database.documents("renown_staff_role_log")).toHaveLength(0);
	});

	test("never on the admin's own account, a stranger's or one without it", async () => {
		seedUsers();
		for (const [userId, status] of [
			[admin.id, 409],
			["nobody", 404],
			[ada.id, 409],
		] as const) {
			const action = confirmActions.reset(userId);
			seedConfirmation(admin.id, action, new Date(START));
			expect((await reset(userId)).response.status).toBe(status);
		}
		expect(database.documents("twoFactor")).toHaveLength(1);
	});

	test("a mod can't reset anyone", async () => {
		seedReset();
		signInStaff("mod", new Date(START));
		expect((await reset(admin.id)).data).toEqual({
			error: "Admin role required",
		});
	});
});
