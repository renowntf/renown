import { beforeEach, expect, mock, test } from "bun:test";
import { STAFF_ALL_SERVERS } from "@renown/game-data";
import type { Db } from "mongodb";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";

const database = createFakeMongoClient();
// The stores name their collections beside code that opens the real
// database on load; the join itself only ever gets the database it is handed.
mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
}));
const { accountDataHandler, joinAccountData, noteSteamLinked } = await import(
	"./account-data"
);
// The fake covers the calls the join makes.
const db = database as unknown as Db;
const NOW = new Date("2026-12-10T00:00:00.000Z");
const EARLY = new Date("2026-11-01T00:00:00.000Z");
const LATE = new Date("2026-12-01T00:00:00.000Z");
const join = {
	fromUserId: "email-account",
	intoUserId: "steam-account",
	steamId: "76561198000000001",
};

function enlistment(_id: string, fields: Record<string, unknown>) {
	return {
		_id,
		callUpCode: null,
		email: null,
		enlistedAt: LATE,
		name: "Recruit",
		number: 9,
		referredBy: null,
		region: null,
		steamId: null,
		updatedAt: LATE,
		...fields,
	};
}

function stored(collection: string, _id: string) {
	return database.documents(collection).find((doc) => doc._id === _id);
}

beforeEach(() => {
	database.clear();
});

/** A Steam ID's row on the ban list, with a site account about to get it. */
function seedBan(fields: Record<string, unknown>) {
	database.seed("renown_staff_bans", [
		{
			_id: join.steamId,
			at: EARLY,
			expiresAt: null,
			name: "Example Merc",
			reason: "Cheating",
			servers: [STAFF_ALL_SERVERS],
			steamId: join.steamId,
			...fields,
		},
	]);
	database.seed("user", [{ _id: "new-account" }, { _id: "someone-else" }]);
	database.seed("session", [
		{ _id: "s1", userId: "new-account" },
		{ _id: "s2", userId: "someone-else" },
	]);
}

test("a ban on every server covers the account that gets the Steam ID", async () => {
	const ends = new Date(Date.now() + 60_000);
	seedBan({ expiresAt: ends });

	await accountDataHandler(db).carryBan({
		steamId: join.steamId,
		userId: "new-account",
	});

	expect(stored("user", "new-account")).toEqual({
		_id: "new-account",
		banExpires: ends,
		banReason: "Cheating",
		banned: true,
	});
	expect(stored("user", "someone-else")).toEqual({ _id: "someone-else" });
	expect(database.documents("session").map((doc) => doc._id)).toEqual(["s2"]);
});

test("a ban that ended, a ban on one server and no ban leave the account alone", async () => {
	const leaves = async () => {
		await accountDataHandler(db).carryBan({
			steamId: join.steamId,
			userId: "new-account",
		});
		expect(stored("user", "new-account")).toEqual({ _id: "new-account" });
		expect(database.documents("session")).toHaveLength(2);
	};
	seedBan({ expiresAt: new Date(Date.now() - 60_000) });
	await leaves();
	seedBan({ servers: ["teufort-01"] });
	await leaves();
	database.seed("renown_staff_bans", []);
	await leaves();
});

test("an email account's place on the list moves to the Steam account", async () => {
	database.seed("renown_enlistments", [
		enlistment(join.fromUserId, {
			callUpCode: "ABC123",
			callUpHandle: "recruit",
			email: "merc@example.com",
			enlistedAt: EARLY,
			number: 3,
			referredBy: "a-friend",
			region: "eu",
		}),
		enlistment("a-recruit", { number: 4, referredBy: join.fromUserId }),
	]);

	await joinAccountData(db, join, NOW);

	expect(stored("renown_enlistments", join.fromUserId)).toBeUndefined();
	expect(stored("renown_enlistments", join.intoUserId)).toEqual({
		_id: join.intoUserId,
		callUpCode: "ABC123",
		callUpHandle: "recruit",
		email: "merc@example.com",
		enlistedAt: EARLY,
		name: "Recruit",
		number: 3,
		referredBy: "a-friend",
		region: "eu",
		steamId: join.steamId,
		updatedAt: NOW,
	});
	expect(stored("renown_enlistments", "a-recruit")?.referredBy).toBe(
		join.intoUserId
	);
});

test("two places on the list become the earlier one", async () => {
	database.seed("renown_enlistments", [
		enlistment(join.fromUserId, {
			callUpCode: "OLD111",
			email: "merc@example.com",
			enlistedAt: EARLY,
			number: 3,
			region: "eu",
		}),
		enlistment(join.intoUserId, {
			callUpCode: "NEW222",
			name: "Steam name",
			number: 9,
			referredBy: join.fromUserId,
			region: "asia",
			steamId: join.steamId,
		}),
	]);

	await joinAccountData(db, join, NOW);

	expect(database.documents("renown_enlistments")).toHaveLength(1);
	expect(stored("renown_enlistments", join.intoUserId)).toMatchObject({
		callUpCode: "NEW222",
		email: "merc@example.com",
		enlistedAt: EARLY,
		name: "Steam name",
		number: 3,
		// Nobody recruits themselves.
		referredBy: null,
		region: "asia",
		steamId: join.steamId,
	});
});

test("the recruitment drive keeps the better counts and every claim", async () => {
	database.seed("renown_recruit_drives", [
		{
			_id: join.fromUserId,
			bestStreak: 7,
			checkInTotal: 12,
			claimed: ["call-up"],
			lastCheckInDay: 20_790,
			streak: 2,
			updatedAt: LATE,
		},
		{
			_id: join.intoUserId,
			bestStreak: 4,
			checkInTotal: 5,
			claimed: ["season-update"],
			lastCheckInDay: 20_797,
			streak: 4,
			updatedAt: LATE,
		},
	]);

	await joinAccountData(db, join, NOW);

	expect(database.documents("renown_recruit_drives")).toEqual([
		{
			_id: join.intoUserId,
			bestStreak: 7,
			checkInTotal: 12,
			claimed: ["season-update", "call-up"],
			lastCheckInDay: 20_797,
			streak: 4,
			updatedAt: NOW,
		},
	]);
});

/** An email account with a full drive; the Steam account was paid 10 XP. */
function seedPaidDrive(announcedAt: Date | null) {
	database.seed("renown_enlistments", [
		enlistment(join.fromUserId, {
			email: "merc@example.com",
			enlistedAt: EARLY,
			number: 3,
			region: "eu",
		}),
		enlistment(join.intoUserId, { number: 9, steamId: join.steamId }),
	]);
	database.seed("renown_recruit_drives", [
		{
			_id: join.fromUserId,
			bestStreak: 30,
			checkInTotal: 30,
			claimed: ["call-up", "season-update"],
			lastCheckInDay: 20_790,
			streak: 30,
			updatedAt: LATE,
		},
	]);
	database.seed("renown_recruit_payouts", [
		{
			_id: join.intoUserId,
			announcedAt,
			announcedBy: announcedAt ? "teufort-01" : null,
			rewards: ["kept-reward"],
			steamId: join.steamId,
			struckAt: LATE,
			xp: 10,
		},
	]);
}

test("a drive payout no server took yet is raised to the joined drive", async () => {
	seedPaidDrive(null);

	await joinAccountData(db, join, NOW);
	const once = structuredClone(database.documents("renown_recruit_payouts"));
	await joinAccountData(db, join, NOW);

	const payout = stored("renown_recruit_payouts", join.intoUserId);
	expect(payout?.xp).toBeGreaterThan(10);
	expect(payout?.rewards).toContain("kept-reward");
	expect(payout?.rewards).not.toHaveLength(1);
	expect(database.documents("renown_recruit_payouts")).toEqual(once);
	expect(database.documents("renown_xp_grants")).toEqual([]);
});

test("a drive payout a server took gets the rest as one XP grant", async () => {
	seedPaidDrive(null);
	await joinAccountData(db, join, NOW);
	const whole = stored("renown_recruit_payouts", join.intoUserId)?.xp as number;
	database.clear();
	seedPaidDrive(LATE);

	await joinAccountData(db, join, NOW);
	await joinAccountData(db, join, NOW);

	// The XP a server already added is not paid again.
	expect(stored("renown_recruit_payouts", join.intoUserId)).toMatchObject({
		announcedAt: LATE,
		xp: 10,
	});
	expect(database.documents("renown_xp_grants")).toMatchObject([
		{ paidAt: null, steamId: join.steamId, xp: whole - 10 },
	]);
});

test("the Steam account keeps its own profile and takes one it lacks", async () => {
	database.seed("renown_profiles", [
		{ _id: join.fromUserId, badges: ["early"] },
	]);
	await joinAccountData(db, join, NOW);
	expect(database.documents("renown_profiles")).toEqual([
		{ _id: join.intoUserId, badges: ["early"] },
	]);

	database.seed("renown_profiles", [
		{ _id: join.intoUserId, badges: ["early"] },
		{ _id: join.fromUserId, badges: ["other"] },
	]);
	await joinAccountData(db, join, NOW);
	expect(database.documents("renown_profiles")).toEqual([
		{ _id: join.intoUserId, badges: ["early"] },
	]);
});

test("the showcase moves to a Steam account with an empty one, and never over a filled one", async () => {
	const showcase = (_id: string, slots: string[], steamId: string | null) => ({
		_id,
		slots,
		steamId,
		updatedAt: LATE,
	});
	const moved = showcase(join.intoUserId, ["grade:1"], join.steamId);
	const own = showcase(join.intoUserId, ["coin:first:1"], join.steamId);
	const from = showcase(join.fromUserId, ["grade:1"], null);
	for (const [before, after] of [
		[[from], moved],
		[[showcase(join.intoUserId, [], join.steamId), from], moved],
		[[own, from], own],
	] as const) {
		database.seed("renown_showcases", before);
		await joinAccountData(db, join, NOW);
		await joinAccountData(db, join, NOW);
		expect(database.documents("renown_showcases")).toEqual([after]);
	}
});

test("read and dismissed announcements follow the merc to the Steam ID", async () => {
	const mark = {
		announcementId: "a1",
		dismissedAt: NOW,
		keepUntil: LATE,
		readAt: NOW,
	};
	database.seed("renown_announcement_marks", [
		{
			...mark,
			_id: `user:${join.fromUserId}:a1`,
			owner: `user:${join.fromUserId}`,
		},
		{
			...mark,
			_id: `user:${join.fromUserId}:a2`,
			announcementId: "a2",
			owner: `user:${join.fromUserId}`,
		},
		{
			...mark,
			_id: `${join.steamId}:a2`,
			announcementId: "a2",
			dismissedAt: null,
			owner: join.steamId,
		},
		{ ...mark, _id: "user:someone-else:a1", owner: "user:someone-else" },
	]);

	await joinAccountData(db, join, NOW);

	expect(
		database
			.documents("renown_announcement_marks")
			.map((doc) => [doc._id, doc.owner, doc.dismissedAt])
			.sort()
	).toEqual([
		[`${join.steamId}:a1`, join.steamId, NOW],
		// Only read on the Steam account, dismissed on the other.
		[`${join.steamId}:a2`, join.steamId, NOW],
		["user:someone-else:a1", "user:someone-else", NOW],
	]);
});

test("a join that ran before changes nothing the second time", async () => {
	database.seed("renown_enlistments", [
		enlistment(join.fromUserId, { callUpCode: "ABC123", number: 3 }),
	]);
	await joinAccountData(db, join, NOW);
	const once = structuredClone(database.documents("renown_enlistments"));

	await joinAccountData(db, join, LATE);

	expect(database.documents("renown_enlistments")).toEqual(once);
});

test("connecting Steam puts the Steam ID on the account's own records", async () => {
	database.seed("renown_enlistments", [
		enlistment(join.fromUserId, { number: 3 }),
	]);
	database.seed("renown_announcement_marks", [
		{
			_id: `user:${join.fromUserId}:a1`,
			announcementId: "a1",
			dismissedAt: null,
			keepUntil: LATE,
			owner: `user:${join.fromUserId}`,
			readAt: NOW,
		},
	]);

	await noteSteamLinked(
		db,
		{ steamId: join.steamId, userId: join.fromUserId },
		NOW
	);

	expect(stored("renown_enlistments", join.fromUserId)).toMatchObject({
		number: 3,
		steamId: join.steamId,
		updatedAt: NOW,
	});
	expect(database.documents("renown_announcement_marks")).toMatchObject([
		{ _id: `${join.steamId}:a1`, owner: join.steamId },
	]);
});

test("tickets of an email account go to the Steam account", async () => {
	database.seed("renown_tickets", [
		{ _id: 1001, status: "open", updatedAt: LATE, userId: join.fromUserId },
		{ _id: 1002, status: "closed", updatedAt: LATE, userId: join.fromUserId },
		{ _id: 1003, status: "open", updatedAt: LATE, userId: "someone-else" },
	]);
	await joinAccountData(db, join, NOW);
	await joinAccountData(db, join, NOW);
	// Only the owner changes: staff's list keeps its order.
	expect(database.documents("renown_tickets")).toEqual([
		{ _id: 1001, status: "open", updatedAt: LATE, userId: join.intoUserId },
		{ _id: 1002, status: "closed", updatedAt: LATE, userId: join.intoUserId },
		{ _id: 1003, status: "open", updatedAt: LATE, userId: "someone-else" },
	]);
});

test("missions of the workshop move to the staying account", async () => {
	database.seed("renown_player_missions", [
		{ _id: "missionaaaa1", owner: join.fromUserId },
		{ _id: "missionaaaa2", owner: "someone-else" },
	]);
	await joinAccountData(db, join, NOW);
	await joinAccountData(db, join, NOW);
	expect(stored("renown_player_missions", "missionaaaa1")?.owner).toBe(
		join.intoUserId
	);
	expect(stored("renown_player_missions", "missionaaaa2")?.owner).toBe(
		"someone-else"
	);
});

test("the notification switches move to the staying account, no browser does", async () => {
	const browser = { _id: "a-browser", userId: join.fromUserId };
	database.seed("renown_push_subscriptions", [browser]);
	database.seed("renown_push_settings", [
		{ _id: join.fromUserId, settings: { items: false }, updatedAt: LATE },
	]);

	await joinAccountData(db, join, NOW);
	await joinAccountData(db, join, LATE);

	expect(database.documents("renown_push_settings")).toEqual([
		{ _id: join.intoUserId, settings: { items: false }, updatedAt: NOW },
	]);
	expect(database.documents("renown_push_subscriptions")).toEqual([browser]);
});

test("a notification switch the staying account set itself wins", async () => {
	database.seed("renown_push_settings", [
		{
			_id: join.fromUserId,
			settings: { items: false, party: false },
			updatedAt: LATE,
		},
		{ _id: join.intoUserId, settings: { party: true }, updatedAt: LATE },
	]);

	await joinAccountData(db, join, NOW);

	expect(database.documents("renown_push_settings")).toEqual([
		{
			_id: join.intoUserId,
			settings: { items: false, party: true },
			updatedAt: NOW,
		},
	]);
});
