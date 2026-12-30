import { describe, expect, test } from "bun:test";
import type { RenownNotification } from "@renown/game-data";
import {
	ada,
	advance,
	bell,
	ben,
	database,
	db,
	now,
	producers,
	request,
	send,
	setNotificationsDown,
	signIn,
	sync,
	useNotificationRoutes,
} from "./notifications-routes-harness";

useNotificationRoutes();

const DAY_MS = 86_400_000;
const INVITE_TTL_MS = 600_000;
/** Past MEMBER_GONE_MS (party-rules.ts). */
const AWAY_TOO_LONG_MS = 301_000;

async function itemsOf(merc: {
	id: string;
	name: string;
}): Promise<readonly RenownNotification[]> {
	signIn(merc);
	return (await bell()).items;
}

/** A game server with room, as its heartbeat left it. */
function server(serverId: string, players: number) {
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Missions",
		map: "mvm_example",
		maxPlayers: 6,
		missionId: "",
		mode: "rift",
		players,
		playlistId: "missions",
		sequence: 1,
		serverId,
		status: "live",
		syncedAt: now(),
	};
}

describe("Party notifications", () => {
	test("an invite, a join and a removal each tell the right merc", async () => {
		signIn(ada);
		const sent = await send("POST", "/api/renown/party/invite", {
			steamId: ben.steamId,
		});
		expect(sent.status).toBe(200);
		const partyId = (sent.data.party as { id: string }).id;

		const [invite] = await itemsOf(ben);
		expect(invite).toMatchObject({
			actions: [
				{ id: "accept", label: "Accept" },
				{ id: "decline", label: "Decline" },
			],
			body: "Example Saxton invited you to their party.",
			data: { inviteId: `${partyId}.${now().getTime()}`, partyId },
			expiresAt: new Date(now().getTime() + INVITE_TTL_MS).toISOString(),
			kind: "party_invite",
			title: "Party invite from Example Saxton",
		});
		// Asking again while the invite stands sends nothing new.
		signIn(ada);
		await send("POST", "/api/renown/party/invite", { steamId: ben.steamId });
		expect(await itemsOf(ben)).toHaveLength(1);

		signIn(ben);
		expect(
			(await send("POST", "/api/renown/party/join", { partyId })).status
		).toBe(200);
		// The answered invite's card goes.
		expect(await itemsOf(ben)).toEqual([]);
		expect((await itemsOf(ada)).map((item) => [item.kind, item.body])).toEqual([
			["party_joined", "Example Gray joined your party."],
		]);

		signIn(ada);
		expect(
			(await send("POST", "/api/renown/party/kick", { steamId: ben.steamId }))
				.status
		).toBe(200);
		expect((await itemsOf(ben)).map((item) => [item.kind, item.body])).toEqual([
			["party_removed", "Example Saxton removed you from the party."],
		]);
	});

	test("a merc dropped for being away is told, once", async () => {
		signIn(ada);
		const sent = await send("POST", "/api/renown/party/invite", {
			steamId: ben.steamId,
		});
		const partyId = (sent.data.party as { id: string }).id;
		signIn(ben);
		await send("POST", "/api/renown/party/join", { partyId });

		advance(AWAY_TOO_LONG_MS);
		signIn(ada);
		for (let ask = 0; ask < 2; ask += 1) {
			expect((await request("/api/renown/party")).status).toBe(200);
			advance(5000);
		}
		expect((await itemsOf(ben)).map((item) => [item.kind, item.body])).toEqual([
			[
				"party_removed",
				"You were away for 5 minutes, so you are no longer in the party.",
			],
		]);
	});

	test("a declined invite's card goes too", async () => {
		signIn(ada);
		const sent = await send("POST", "/api/renown/party/invite", {
			steamId: ben.steamId,
		});
		const partyId = (sent.data.party as { id: string }).id;
		signIn(ben);
		expect((await bell()).unread).toBe(1);
		await send("POST", "/api/renown/party/decline", { partyId });
		expect(await bell()).toMatchObject({ items: [], unread: 0 });
	});

	test("an invite taken back leaves the bell", async () => {
		signIn(ada);
		await send("POST", "/api/renown/party/invite", { steamId: ben.steamId });
		expect(await itemsOf(ben)).toHaveLength(1);
		signIn(ada);
		expect(
			(await send("POST", "/api/renown/party/kick", { steamId: ben.steamId }))
				.status
		).toBe(200);
		signIn(ben);
		expect(await bell()).toMatchObject({ items: [], unread: 0 });
	});

	test("a party that ends takes its open invites off the bell", async () => {
		signIn(ada);
		await send("POST", "/api/renown/party/invite", { steamId: ben.steamId });
		expect(await itemsOf(ben)).toHaveLength(1);
		signIn(ada);
		expect((await send("POST", "/api/renown/party/leave", {})).status).toBe(
			200
		);
		signIn(ben);
		expect(await bell()).toMatchObject({ items: [], unread: 0 });
	});

	test("a seat on a server tells every member the match is ready", async () => {
		database.seed("renown_server_heartbeats", [server("teufort-01", 2)]);
		signIn(ada);
		const created = await send("POST", "/api/renown/party/create", {});
		const code = (created.data.party as { code: string }).code;
		signIn(ben);
		await send("POST", "/api/renown/party/join", { code });
		await send("POST", "/api/renown/party/ready", { ready: true });
		signIn(ada);
		const queued = await send("POST", "/api/renown/party/queue", {});
		expect((queued.data.queue as { stage: string }).stage).toBe("ready");
		for (const merc of [ada, ben]) {
			const ready = (await itemsOf(merc)).filter(
				(item) => item.kind === "queue_ready"
			);
			expect(ready).toHaveLength(1);
			expect(ready[0]).toMatchObject({
				actions: [{ id: "accept", label: "Join" }],
				data: { serverId: "teufort-01" },
				link: "/play",
				title: "Your match is ready!",
			});
			expect(ready[0]?.expiresAt).not.toBeNull();
		}
	});
});

describe("Sync notifications", () => {
	test("a coin struck is on the bell once, linked to the achievements", async () => {
		await sync(ada.steamId, { stats: { robotsKilled: 100 } });
		await sync(ada.steamId, { stats: { robotsKilled: 150 } });
		const coins = (await itemsOf(ada)).filter(
			(item) => item.kind === "achievement"
		);
		expect(coins).toHaveLength(1);
		expect(coins[0]).toMatchObject({
			body: "Scrap Merchant: Gravel coin struck. +100 XP",
			data: { achievementId: "scrap-merchant", tier: "0" },
			link: "/records?view=achievements",
			title: "Achievement unlocked!",
		});
	});

	test("the same sync news twice notifies once", async () => {
		const news = {
			achievements: [],
			birthday: {
				boostUntil: 0,
				grants: [],
				partyGifts: ["Party Hat"],
				week: false,
			},
			contractXp: [{ id: "daily-example", title: "Example Daily", xp: 300 }],
			recruitDrive: null,
			seasonNumber: 3,
			seasonPass: { level: 4, waiting: 2 },
			serviceBadges: [
				{ id: "one-year-club", name: "One-Year Club", xp: 500, years: 1 },
			],
		};
		await producers.notifySyncNews(db(), ada.steamId, news, now());
		await producers.notifySyncNews(db(), ada.steamId, news, now());
		const items = await itemsOf(ada);
		expect(items.map((item) => [item.kind, item.body]).sort()).toEqual([
			[
				"badge",
				"New badge: One-Year Club. Thanks for 1 year of service! It is in your Collector's Book.",
			],
			["contract_complete", "Example Daily is complete. +300 XP"],
			[
				"item_received",
				"New item acquired: Party Hat. Happy birthday, Team Fortress!",
			],
			["level_up", "You reached season pass level 4. 2 rewards wait for you."],
		]);
		// Badges open the Collector's Book, items the Loadout (no /locker link).
		expect(items.find((item) => item.kind === "badge")?.link).toBe(
			"/items#book"
		);
		expect(items.find((item) => item.kind === "item_received")?.link).toBe(
			"/loadout"
		);
	});

	test("yesterday's payout and today's of one contract are two notices", async () => {
		database.seed(
			"renown_contract_payouts",
			["day-20776", "day-20777"].map((paidPeriod, index) => ({
				_id: `${ada.steamId}:daily-example:${paidPeriod}`,
				announcedAt: null,
				announcedBy: null,
				contractId: "daily-example",
				paidPeriod,
				source: null,
				steamId: ada.steamId,
				struckAt: new Date(now().getTime() - DAY_MS * (1 - index)),
				title: "Example Daily",
				xp: 300 + index,
			}))
		);
		await sync(ada.steamId);
		const told = (await itemsOf(ada)).filter(
			(item) => item.kind === "contract_complete"
		);
		expect(told.map((item) => item.body).sort()).toEqual([
			"Example Daily is complete. +300 XP",
			"Example Daily is complete. +301 XP",
		]);
	});

	test("a payout told again the next day is still one notice", async () => {
		const news = {
			achievements: [],
			birthday: { boostUntil: 0, grants: [], partyGifts: [], week: false },
			contractXp: [
				{
					id: "daily-example",
					period: "day-20777",
					title: "Example Daily",
					xp: 300,
				},
			],
			recruitDrive: null,
			seasonNumber: 3,
			seasonPass: null,
			serviceBadges: [],
		};
		await producers.notifySyncNews(db(), ada.steamId, news, now());
		advance(DAY_MS);
		await producers.notifySyncNews(db(), ada.steamId, news, now());
		expect(await itemsOf(ada)).toHaveLength(1);
	});

	test("a notification store that is down never costs the merc the sync", async () => {
		setNotificationsDown(true);
		const answer = await sync(ada.steamId, { stats: { robotsKilled: 100 } });
		expect(answer.accepted).toBe(true);
		expect(answer.achievements).toHaveLength(1);
		expect(answer.notifications).toBeNull();
	});
});

describe("Other producers", () => {
	test("a recruit who enlists through a call-up tells the merc who sent it", async () => {
		database.seed("renown_enlistments", [
			{
				_id: ada.id,
				callUpCode: "EXAMPLE2",
				email: null,
				enlistedAt: now(),
				name: ada.name,
				number: 1,
				region: null,
				steamId: ada.steamId,
				updatedAt: now(),
			},
		]);
		signIn(ben);
		expect(
			(await send("POST", "/api/renown/enlistment", { referredBy: "EXAMPLE2" }))
				.status
		).toBe(200);
		expect((await itemsOf(ada)).map((item) => [item.kind, item.body])).toEqual([
			["recruit_joined", "Example Gray enlisted through your call-up."],
		]);
	});

	test("a community goal tells each merc how it ended for them, once", async () => {
		const goal = {
			defeated: true,
			id: "example-goal",
			name: "Example Smissmas",
		};
		const merc = { steamId: ada.steamId, tier: "Gold Contributor", xp: 750 };
		expect(await producers.notifyCommunityGoal(db(), merc, goal, now())).toBe(
			true
		);
		expect(await producers.notifyCommunityGoal(db(), merc, goal, now())).toBe(
			false
		);
		expect((await itemsOf(ada))[0]).toMatchObject({
			body: "Example Smissmas is over: the robots are beaten. You finished as Gold Contributor. +750 XP",
			kind: "community_goal",
			link: "/contracts#community-goal",
			title: "Example Smissmas",
		});
	});
});
