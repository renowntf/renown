import { describe, expect, spyOn, test } from "bun:test";
import { parseStaffAnswer, STAFF_STAC_REASON } from "@renown/game-data";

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
	syncToken,
	useChatRoutes,
} from "./chat-routes-harness";
import { LIST_MAX } from "./staff-users";

// IP bans and StAC's bans (staff-ban-store.ts, staff-bans.ts). Example data
// only: the Steam IDs are made up and the IPs are documentation addresses.

useChatRoutes();

const GAME = { authorization: `Bearer ${syncToken}` };
const STRANGER = "76561198000009500";
const IP = "203.0.113.9";
const OTHER_IP = "198.51.100.20";
const BANS = "/api/renown/admin/staff/bans";

function signInAdmin(): void {
	database.seed("user", [
		{ _id: admin.id, name: admin.name, role: "admin" },
		{ _id: ben.id, name: ben.name, role: "user" },
		{ _id: cal.id, name: cal.name, role: "user" },
	]);
	signIn(admin, "admin");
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

interface GameList {
	bans: { reason: string; steamId64: string; withIp?: boolean }[];
	ipBans: {
		expiresAt: number | null;
		ip: string;
		reason: string;
		steamId64: string | null;
	}[];
	version: string;
}

async function gameList(server = "teufort-01"): Promise<GameList> {
	const response = await request(`/api/game/staff?server=${server}`, {
		headers: GAME,
	});
	expect(response.status).toBe(200);
	return (await response.json()) as GameList;
}

async function fromGame(body: Record<string, unknown>): Promise<boolean> {
	const { data, response } = await send(
		"POST",
		"/api/game/staff/bans",
		{ server: "teufort-01", ...body },
		GAME
	);
	expect(response.status).toBe(200);
	return data.done === true;
}

async function ban(body: Record<string, unknown>): Promise<number> {
	const { response } = await send("POST", BANS, {
		minutes: 60,
		reason: "Cheating",
		servers: ["*"],
		...body,
	});
	return response.status;
}

/** Bans as they are stored, the oldest first. */
function storedBans(count: number, expiresAt: Date | null) {
	return Array.from({ length: count }, (_, index) => {
		const steamId = `76561198${100_000_000 + index}`;
		return {
			_id: steamId,
			at: new Date(START - (count - index) * 1000),
			by: { id: admin.id, name: admin.name },
			expiresAt,
			name: "Example Merc",
			reason: "Example reason",
			servers: ["*"],
			source: "web",
			steamId,
		};
	});
}

describe("Staff: more bans than the site reads", () => {
	test("one that ran out takes no place of one in force", async () => {
		signInAdmin();
		const over = storedBans(LIST_MAX, new Date(START - 1000));
		const [held] = storedBans(1, null);
		database.seed("renown_staff_bans", [
			...over,
			{ ...held, _id: STRANGER, steamId: STRANGER },
		]);
		database.seed("renown_staff_ip_bans", [
			...over.map((row) => ({ ...row, id: row._id, ip: OTHER_IP })),
			{ ...held, _id: `${IP}|`, id: "example", ip: IP, steamId: null },
		]);
		const list = await gameList();
		expect(list.bans.map((row) => row.steamId64)).toEqual([STRANGER]);
		expect(list.ipBans.map((row) => row.ip)).toEqual([IP]);
	});

	test("the newest are kept, and the log says that the limit is reached", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => undefined);
		try {
			signInAdmin();
			const rows = storedBans(LIST_MAX + 1, null);
			database.seed("renown_staff_bans", rows);
			await gameList();
			const sent = new Set((await gameList()).bans.map((row) => row.steamId64));
			expect(sent.size).toBe(LIST_MAX);
			expect(sent.has(String(rows.at(-1)?._id))).toBe(true);
			expect(sent.has(String(rows[0]?._id))).toBe(false);
			// Once, not on every read.
			expect(
				warn.mock.calls.filter(([words]) =>
					String(words).startsWith(`Renown reads at most ${LIST_MAX} bans`)
				)
			).toHaveLength(1);
		} finally {
			warn.mockRestore();
		}
	});
});

describe("Staff: IP bans from the staff page", () => {
	test("an IP alone reaches the servers it names, and lifts by its id", async () => {
		signInAdmin();
		expect(await ban({ ip: IP, servers: ["teufort-01"] })).toBe(200);
		expect((await gameList()).ipBans).toEqual([
			{
				expiresAt: START / 1000 + 3600,
				ip: IP,
				reason: "Cheating",
				steamId64: null,
			},
		]);
		expect((await gameList("expeditions-01")).ipBans).toEqual([]);
		const view = await staffView();
		expect(view.ipBans[0]).toMatchObject({
			by: admin.name,
			ip: IP,
			source: "web",
			steamId: null,
		});
		expect(view.log[0]?.target).toEqual({ ip: IP, name: "", steamId: "" });

		advance(1000);
		const lifted = await send(
			"DELETE",
			`/api/renown/admin/staff/ip-bans/${view.ipBans[0]?.id}`
		);
		expect(lifted.response.status).toBe(200);
		expect((await gameList()).ipBans).toEqual([]);
		expect((await staffView()).log.map((entry) => entry.action)).toEqual([
			"unban",
			"ban",
		]);
	});

	test("an account and its IP: the first server to see them adds the IP, and lifting lifts both", async () => {
		signInAdmin();
		expect(await ban({ steamId: ben.steamId, withIp: true })).toBe(200);
		expect((await gameList()).bans[0]?.withIp).toBe(true);
		expect((await staffView()).bans[0]?.waitsForIp).toBe(true);

		advance(1000);
		const seen = { action: "add-ip", steamId64: ben.steamId };
		expect(await fromGame({ ...seen, ip: IP })).toBe(true);
		// One IP per ban: a second server's answer changes nothing.
		expect(await fromGame({ ...seen, ip: OTHER_IP })).toBe(false);
		const list = await gameList();
		expect(list.bans[0]?.withIp).toBeUndefined();
		expect(list.ipBans).toEqual([
			{
				expiresAt: START / 1000 + 3600,
				ip: IP,
				reason: "Cheating",
				steamId64: ben.steamId,
			},
		]);
		const view = await staffView();
		expect(view.bans[0]?.waitsForIp).toBe(false);
		expect(view.log[0]).toMatchObject({ action: "ban-ip", by: admin.name });

		const lifted = await send("DELETE", `${BANS}/${ben.steamId}`);
		expect(lifted.response.status).toBe(200);
		const after = await gameList();
		expect([after.bans, after.ipBans]).toEqual([[], []]);
		expect(
			database.documents("user").find((row) => row._id === ben.id)?.banned
		).toBe(false);
	});

	test("an IP is taken only for a ban that asks for it", async () => {
		signInAdmin();
		await ban({ steamId: ben.steamId });
		expect(
			await fromGame({ action: "add-ip", ip: IP, steamId64: ben.steamId })
		).toBe(false);
		expect(database.documents("renown_staff_ip_bans")).toHaveLength(0);
	});

	test("two banned accounts on one IP: lifting one keeps the other's", async () => {
		signInAdmin();
		await ban({ ip: IP, steamId: ben.steamId });
		await ban({ ip: IP, steamId: cal.steamId });
		await send("DELETE", `${BANS}/${ben.steamId}`);
		expect((await gameList()).ipBans.map((row) => row.steamId64)).toEqual([
			cal.steamId,
		]);
	});

	test("a new length for the account is the length of its IP too", async () => {
		signInAdmin();
		await ban({ ip: IP, steamId: STRANGER });
		await ban({ minutes: null, steamId: STRANGER });
		expect((await gameList()).ipBans[0]?.expiresAt).toBeNull();
	});

	test("refuses an IP no player has, and a ban of nobody", async () => {
		signInAdmin();
		expect(await ban({ ip: "127.0.0.1" })).toBe(400);
		expect(await ban({ ip: "203.0.113.999" })).toBe(400);
		expect(await ban({})).toBe(400);
		expect(await ban({ ip: IP, withIp: true })).toBe(400);
		const missing = await send(
			"DELETE",
			"/api/renown/admin/staff/ip-bans/00000000-0000-4000-8000-000000000000"
		);
		expect(missing.response.status).toBe(404);
		const address = await send(
			"DELETE",
			`/api/renown/admin/staff/ip-bans/${IP}`
		);
		expect(address.response.status).toBe(404);
	});

	test("an IP ban that ran out is gone", async () => {
		signInAdmin();
		await ban({ ip: IP });
		advance(3_600_001);
		expect((await gameList()).ipBans).toEqual([]);
		expect((await staffView()).ipBans).toEqual([]);
	});
});

describe("Staff: a ban on every server becomes a ban on one", () => {
	const siteBan = () => {
		const row = database.documents("user").find((user) => user._id === ben.id);
		return { banned: row?.banned, reason: row?.banReason };
	};

	test("the site account is free again, the one server still refuses", async () => {
		signInAdmin();
		await ban({ steamId: ben.steamId });
		expect(siteBan()).toEqual({ banned: true, reason: "Cheating" });
		advance(1000);
		await ban({
			over: new Date(START).toISOString(),
			servers: ["teufort-01"],
			steamId: ben.steamId,
		});
		expect(siteBan()).toEqual({ banned: false, reason: null });
		expect((await staffView()).bans).toEqual([
			expect.objectContaining({
				servers: ["teufort-01"],
				steamId: ben.steamId,
			}),
		]);
		expect((await gameList()).bans).toHaveLength(1);
		expect((await gameList("expeditions-01")).bans).toEqual([]);
	});

	test("a site ban made another way stays", async () => {
		signInAdmin();
		await ban({ steamId: ben.steamId });
		database.seed(
			"user",
			database
				.documents("user")
				.map((user) =>
					user._id === ben.id
						? { ...user, banExpires: null, banReason: "Chargeback" }
						: user
				)
		);
		await ban({
			over: new Date(START).toISOString(),
			servers: ["teufort-01"],
			steamId: ben.steamId,
		});
		expect(siteBan()).toEqual({ banned: true, reason: "Chargeback" });
	});
});

describe("Staff: bans made in game", () => {
	test("StAC's ban is marked, with what it saw and the demo for staff only", async () => {
		signInAdmin();
		await fromGame({
			action: "ban",
			minutes: 0,
			reason:
				"[StAC] Banned for 5 fake angle detections. Demo file: auto-1.dem",
			stac: true,
			steamId64: ben.steamId,
		});
		const view = await staffView();
		expect(view.bans[0]).toMatchObject({
			by: "StAC",
			demo: "auto-1.dem",
			detection: "5 fake angle detections",
			expiresAt: null,
			reason: STAFF_STAC_REASON,
			source: "stac",
		});
		expect(view.log[0]).toMatchObject({ action: "ban", by: "StAC" });
		expect(view.log[0]?.detail).toContain("5 fake angle detections");
		// The player and the servers get the plain reason.
		expect((await gameList()).bans[0]?.reason).toBe(STAFF_STAC_REASON);
		expect(
			database.documents("user").find((row) => row._id === ben.id)?.banReason
		).toBe(STAFF_STAC_REASON);

		await send("DELETE", `${BANS}/${ben.steamId}`);
		expect((await gameList()).bans).toEqual([]);
	});

	test("sm_banip and sm_unban of an IP, with the account banned on it", async () => {
		signInAdmin();
		await fromGame({
			action: "ban",
			bySteamId64: admin.steamId,
			ip: IP,
			minutes: 30,
			name: "Example Stranger",
			reason: "Evading",
		});
		await ban({ ip: IP, steamId: ben.steamId });
		const view = await staffView();
		expect(view.ipBans).toHaveLength(2);
		expect(view.ipBans.find((row) => row.steamId === null)).toMatchObject({
			by: admin.name,
			name: "Example Stranger",
			source: "game",
		});
		expect(await fromGame({ action: "unban", ip: IP })).toBe(true);
		const after = await gameList();
		expect([after.bans, after.ipBans]).toEqual([[], []]);
		expect(await fromGame({ action: "unban", ip: IP })).toBe(false);
	});

	test("a ban sent twice counts once, and a kept one counts from when it was made", async () => {
		signInAdmin();
		const body = {
			action: "ban",
			at: START / 1000,
			ip: IP,
			key: "teufort-01-1796126400-1",
			minutes: 60,
			reason: "Evading",
		};
		advance(30 * 60_000);
		await fromGame(body);
		await fromGame(body);
		expect((await staffView()).log).toHaveLength(1);
		expect((await gameList()).ipBans[0]?.expiresAt).toBe(START / 1000 + 3600);
		// One that ran out before it got here bans nobody.
		advance(3_600_000);
		expect(await fromGame({ ...body, key: "teufort-01-1796126400-2" })).toBe(
			false
		);
	});

	test("a game ban of nobody or of this machine is refused", async () => {
		for (const body of [
			{ action: "ban" },
			{ action: "ban", ip: "127.0.0.1" },
			{ action: "add-ip", steamId64: ben.steamId },
		]) {
			const { response } = await send(
				"POST",
				"/api/game/staff/bans",
				body,
				GAME
			);
			expect(response.status).toBe(400);
		}
	});
});
