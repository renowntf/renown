import { describe, expect, test } from "bun:test";
import { parseBanRefusal, parseStaffAnswer } from "@renown/game-data";

import {
	admin,
	advance,
	ben,
	cal,
	database,
	request,
	send,
	signIn,
	START,
	useChatRoutes,
} from "./chat-routes-harness";

// What staff may not do unseen to a ban or a mute somebody else made
// (staff-ban-over.ts). Example data only: the Steam IDs are made up and the IP
// is a documentation address.

useChatRoutes();

const BANS = "/api/renown/admin/staff/bans";
const MUTES = "/api/renown/chat/mod/mutes";
const IP = "203.0.113.9";
const FIRST = new Date(START).toISOString();
const SECOND = new Date(START + 1000).toISOString();

/** Signs in a site admin, alone on the page or with these flags on the list. */
function signInAdmin(flags?: string): void {
	database.seed("user", [
		{ _id: admin.id, name: admin.name, role: "admin" },
		{ _id: ben.id, name: ben.name, role: "user" },
		{ _id: cal.id, name: cal.name, role: "user" },
	]);
	if (flags) {
		const owner = { id: "chat-owner", name: "Example Owner" };
		const row = {
			addedBy: owner,
			immunity: 50,
			servers: ["*"],
			updatedAt: new Date(START),
		};
		database.seed("renown_staff_admins", [
			{
				...row,
				_id: admin.steamId,
				flags,
				name: admin.name,
				role: "moderator",
				steamId: admin.steamId,
			},
			{
				...row,
				_id: cal.steamId,
				flags: "z",
				name: cal.name,
				role: "owner",
				steamId: cal.steamId,
			},
		]);
	}
	signIn(admin, "admin");
}

async function ban(body: Record<string, unknown>) {
	const { data, response } = await send("POST", BANS, {
		minutes: 60,
		reason: "Cheating",
		servers: ["*"],
		...body,
	});
	return { data, status: response.status };
}

async function staffView() {
	const answer = parseStaffAnswer(
		await (await request("/api/renown/admin/staff")).json()
	);
	if (!answer) {
		throw new Error("The staff view's answer has the wrong shape");
	}
	return answer;
}

const status = async (method: "DELETE", path: string) =>
	(await send(method, path)).response.status;

describe("Staff: a ban over one in force", () => {
	test("a sooner end is refused with the ban in force, until it names that one", async () => {
		signInAdmin();
		await ban({ minutes: null, steamId: ben.steamId });
		advance(1000);
		const day = { minutes: 1440, reason: "Spam", steamId: ben.steamId };
		const refused = await ban(day);
		expect(refused.status).toBe(409);
		expect(parseBanRefusal(refused.data)).toEqual({
			at: FIRST,
			by: admin.name,
			expiresAt: null,
			reason: "Cheating",
			servers: ["*"],
		});
		expect((await staffView()).bans[0]?.expiresAt).toBeNull();

		expect((await ban({ ...day, over: SECOND })).status).toBe(409);
		expect((await ban({ ...day, over: FIRST })).status).toBe(200);
		expect((await staffView()).bans[0]).toMatchObject({
			at: SECOND,
			reason: "Spam",
		});
	});

	test("fewer servers are refused too, a longer and wider ban is not", async () => {
		signInAdmin();
		await ban({ servers: ["teufort-01"], steamId: ben.steamId });
		expect(
			(await ban({ servers: ["expeditions-01"], steamId: ben.steamId })).status
		).toBe(409);
		expect((await ban({ steamId: ben.steamId })).status).toBe(200);
		expect(
			(await ban({ servers: ["teufort-01"], steamId: ben.steamId })).status
		).toBe(409);
		expect((await ban({ minutes: null, steamId: ben.steamId })).status).toBe(
			200
		);
	});

	test("an IP on its own is the same, and a ban that ran out is in no one's way", async () => {
		signInAdmin();
		await ban({ ip: IP, minutes: 120 });
		expect((await ban({ ip: IP })).status).toBe(409);
		// The account is another ban than the IP alone.
		expect((await ban({ ip: IP, steamId: ben.steamId })).status).toBe(200);
		advance(7_200_001);
		expect((await ban({ ip: IP, minutes: 1 })).status).toBe(200);
	});

	test("making a ban weaker takes the unban flag", async () => {
		signInAdmin("bd");
		expect((await ban({ minutes: null, steamId: ben.steamId })).status).toBe(
			200
		);
		const weaker = { over: FIRST, steamId: ben.steamId };
		expect((await ban(weaker)).status).toBe(403);
		expect((await staffView()).bans[0]?.expiresAt).toBeNull();
		signInAdmin("bde");
		expect((await ban(weaker)).status).toBe(200);
	});
});

describe("Staff: a lift on an old page", () => {
	test("leaves a ban somebody made since", async () => {
		signInAdmin();
		const path = `${BANS}/${ben.steamId}`;
		await ban({ steamId: ben.steamId });
		advance(1000);
		await ban({ minutes: null, steamId: ben.steamId });
		expect(await status("DELETE", `${path}?at=${FIRST}`)).toBe(409);
		expect((await staffView()).bans).toHaveLength(1);
		expect(await status("DELETE", `${path}?at=${SECOND}`)).toBe(200);
		expect((await staffView()).bans).toEqual([]);
		expect(await status("DELETE", `${path}?at=${SECOND}`)).toBe(404);
	});

	test("leaves an IP ban somebody made since", async () => {
		signInAdmin();
		await ban({ ip: IP });
		advance(1000);
		await ban({ ip: IP, minutes: null });
		const id = (await staffView()).ipBans[0]?.id;
		const path = `/api/renown/admin/staff/ip-bans/${id}`;
		expect(await status("DELETE", `${path}?at=${FIRST}`)).toBe(409);
		expect((await staffView()).ipBans).toHaveLength(1);
		expect(await status("DELETE", `${path}?at=${SECOND}`)).toBe(200);
		expect((await staffView()).ipBans).toEqual([]);
	});

	test("leaves a chat ban somebody made since", async () => {
		signInAdmin();
		const mute = (minutes: number | null) =>
			send("POST", MUTES, {
				minutes,
				reason: "Example reason",
				steamId: ben.steamId,
			});
		await mute(60);
		advance(1000);
		await mute(null);
		const path = `${MUTES}/${ben.steamId}`;
		expect(await status("DELETE", `${path}?at=${FIRST}`)).toBe(409);
		expect(database.documents("renown_chat_mutes")).toHaveLength(1);
		expect(await status("DELETE", `${path}?at=${SECOND}`)).toBe(200);
		expect(database.documents("renown_chat_mutes")).toHaveLength(0);
		expect(await status("DELETE", `${path}?at=${SECOND}`)).toBe(404);
	});
});
