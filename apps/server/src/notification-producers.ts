import {
	type AchievementStrike,
	CLASS_CLEAR_KIND,
	PLAY_PATH,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { readGameAnnouncements } from "./announcement-store";
import type { BirthdaySyncNews } from "./birthday-store";
import type { ContractPayout } from "./contract-payout-store";
import { readUnreadTotal } from "./notification-answer";
import { closeNotifications, notifyDb } from "./notification-store";
import type { RecruitPayout } from "./recruit-drive-model";
import type { SeasonPassSyncNews } from "./season-pass-store";
import type { ServiceBadgeNews } from "./service-store";
import { Database } from "./services/database";

// What each feature tells a merc, in TF2's short voice. Every one goes
// through `notifyDb` (notification-store.ts) with a dedupe key, so the same
// event never notifies twice, and none of them ever throws into the feature
// that called it.

/** Where an item notice opens: the Loadout, which holds everything a merc
 * owns and wears (it was the Locker, /locker, which the site still sends on
 * to the Loadout). */
const LOADOUT_LINK = "/loadout";

/** The UTC day of a moment: a payout key for contracts paid once a period. */
function dayOf(now: Date): string {
	return now.toISOString().slice(0, 10);
}

/** One party invite: `inviteId` is the party and the moment it was sent. */
export function partyInviteId(partyId: string, sentAt: Date): string {
	return `${partyId}.${sentAt.getTime()}`;
}

export function notifyPartyInvite(
	db: Db,
	invite: {
		expiresAt: Date;
		from: string;
		partyId: string;
		sentAt: Date;
		steamId: string;
	},
	now: Date
): Promise<boolean> {
	const inviteId = partyInviteId(invite.partyId, invite.sentAt);
	return notifyDb(
		db,
		invite.steamId,
		{
			body: `${invite.from} invited you to their party.`,
			data: { inviteId, partyId: invite.partyId },
			dedupeKey: `party_invite:${inviteId}`,
			expiresAt: invite.expiresAt,
			kind: "party_invite",
			link: PLAY_PATH,
			title: `Party invite from ${invite.from}`,
		},
		now
	);
}

/** The invite was answered or taken back: its card goes. */
export function closePartyInvite(
	db: Db,
	steamId: string,
	partyId: string,
	now: Date
): Promise<void> {
	return closeNotifications(
		db,
		steamId,
		{ dataKey: "partyId", dataValue: partyId, kind: "party_invite" },
		now
	);
}

/** Tells the members already in a party that someone joined. */
export async function notifyPartyJoined(
	db: Db,
	party: { memberIds: readonly string[]; partyId: string },
	joined: { displayName: string; steamId: string },
	now: Date
): Promise<void> {
	for (const steamId of party.memberIds) {
		if (steamId === joined.steamId) {
			continue;
		}
		await notifyDb(
			db,
			steamId,
			{
				body: `${joined.displayName} joined your party.`,
				data: { partyId: party.partyId, steamId: joined.steamId },
				dedupeKey: `party_joined:${party.partyId}:${joined.steamId}:${now.getTime()}`,
				kind: "party_joined",
				link: PLAY_PATH,
			},
			now
		);
	}
}

export function notifyPartyRemoved(
	db: Db,
	removed: { by: string; partyId: string; steamId: string },
	now: Date
): Promise<boolean> {
	return notifyDb(
		db,
		removed.steamId,
		{
			body: `${removed.by} removed you from the party.`,
			data: { partyId: removed.partyId },
			dedupeKey: `party_removed:${removed.partyId}:${now.getTime()}`,
			kind: "party_removed",
			link: PLAY_PATH,
		},
		now
	);
}

/** Tells a merc that the party went on without them while they were away. */
export function notifyPartyAway(
	db: Db,
	away: { partyId: string; steamId: string },
	now: Date
): Promise<boolean> {
	return notifyDb(
		db,
		away.steamId,
		{
			body: "You were away for 5 minutes, so you are no longer in the party.",
			data: { partyId: away.partyId },
			dedupeKey: `party_removed:${away.partyId}:${now.getTime()}`,
			kind: "party_removed",
			link: PLAY_PATH,
		},
		now
	);
}

/** How a merc got out of the queue without their party. */
export type QueueLeftWhy = "joined_server" | "left";

/**
 * Tells a party that a member is out of the queue while the others stay in
 * line. A merc who left by joining a server from the game is told too.
 */
export async function notifyQueueLeft(
	db: Db,
	left: {
		displayName: string;
		partyId: string | null;
		steamId: string;
		why: QueueLeftWhy;
	},
	now: Date
): Promise<void> {
	const joined = left.why === "joined_server";
	const party = left.partyId
		? await db
				.collection<{ _id: string; memberIds: string[] }>("renown_parties")
				.findOne({ _id: left.partyId })
		: null;
	const told = new Set(party?.memberIds ?? []);
	if (joined) {
		told.add(left.steamId);
	} else {
		told.delete(left.steamId);
	}
	for (const steamId of told) {
		const body =
			steamId === left.steamId
				? "You joined a Renown server, so you left the queue."
				: `${left.displayName} ${joined ? "joined a server and left the queue" : "left the queue"}.`;
		await notifyDb(
			db,
			steamId,
			{
				body,
				data: {
					...(left.partyId ? { partyId: left.partyId } : {}),
					steamId: left.steamId,
				},
				dedupeKey: `queue_left:${left.steamId}:${now.getTime()}`,
				kind: "queue_left",
				link: PLAY_PATH,
			},
			now
		);
	}
}

/** A slot is held on a server: the merc's match is ready. */
export function notifyQueueReady(
	db: Db,
	seat: {
		entryId: string | null;
		expiresAt: Date;
		label: string;
		location?: string | null;
		pingUrl?: string | null;
		serverId: string;
		steamId: string;
	},
	now: Date
): Promise<boolean> {
	return notifyDb(
		db,
		seat.steamId,
		{
			body: `A spot is held for you on ${seat.label}. Join before it goes!`,
			data: {
				matchId: `${seat.serverId}.${seat.expiresAt.getTime()}`,
				serverId: seat.serverId,
				...(seat.entryId ? { entryId: seat.entryId } : {}),
				// The card shows the merc's ping to the server.
				...(seat.location ? { location: seat.location } : {}),
				...(seat.pingUrl ? { pingUrl: seat.pingUrl } : {}),
			},
			dedupeKey: `queue_ready:${seat.serverId}:${seat.expiresAt.getTime()}`,
			expiresAt: seat.expiresAt,
			kind: "queue_ready",
			link: PLAY_PATH,
		},
		now
	);
}

/**
 * The merc left the queue or their match: a "match is ready" notice would
 * only send them to a slot that is gone, so it is closed.
 */
export function closeQueueReady(
	db: Db,
	steamId: string,
	now: Date
): Promise<void> {
	return closeNotifications(db, steamId, { kind: "queue_ready" }, now);
}

/** What one sync answer handed a game server for a merc. */
export interface SyncNews {
	achievements: readonly AchievementStrike[];
	birthday: BirthdaySyncNews;
	contractXp: readonly ContractPayout[];
	recruitDrive: RecruitPayout | null;
	seasonNumber: number;
	seasonPass: SeasonPassSyncNews | null;
	serviceBadges: readonly ServiceBadgeNews[];
}

/** One notification per thing a sync brought. Never throws. */
export async function notifySyncNews(
	db: Db,
	steamId: string,
	news: SyncNews,
	now: Date
): Promise<void> {
	const day = dayOf(now);
	for (const coin of news.achievements) {
		await notifyDb(
			db,
			steamId,
			{
				body: `${coin.name}: ${coin.label} coin struck. +${coin.xp} XP`,
				data: { achievementId: coin.id, tier: coin.tier },
				dedupeKey: `achievement:${coin.id}:${coin.tier}`,
				kind: "achievement",
				link: "/records?view=achievements",
			},
			now
		);
	}
	for (const contract of news.contractXp) {
		if ("kind" in contract && contract.kind === CLASS_CLEAR_KIND) {
			await notifyDb(
				db,
				steamId,
				{
					body: `Class clear, ${contract.title}. +${contract.xp} XP`,
					data: { contractId: contract.id },
					dedupeKey: `class_clear:${contract.id}`,
					kind: "contract_complete",
					link: PLAY_PATH,
				},
				now
			);
			continue;
		}
		await notifyDb(
			db,
			steamId,
			{
				body: `${contract.title} is complete. +${contract.xp} XP`,
				data: { contractId: contract.id },
				// The period, not the day it is told: yesterday's payout can come
				// today, next to today's. One kept by an older API names none.
				dedupeKey: `contract_complete:${contract.id}:${contract.period ?? day}`,
				kind: "contract_complete",
				link: "/contracts",
			},
			now
		);
	}
	for (const badge of news.serviceBadges) {
		await notifyDb(
			db,
			steamId,
			{
				body: `New badge: ${badge.name}. Thanks for ${badge.years} ${badge.years === 1 ? "year" : "years"} of service! It is in your Collector's Book.`,
				data: { badgeId: badge.id },
				dedupeKey: `badge:${badge.id}`,
				kind: "badge",
				// Service badges are kept in the Collector's Book (Items).
				link: "/items#book",
			},
			now
		);
	}
	for (const gift of news.birthday.partyGifts) {
		await notifyDb(
			db,
			steamId,
			{
				body: `New item acquired: ${gift}. Happy birthday, Team Fortress!`,
				dedupeKey: `tf_birthday_gift:${now.getUTCFullYear()}:${gift}`,
				kind: "item_received",
				link: LOADOUT_LINK,
			},
			now
		);
	}
	const rewards = news.recruitDrive?.rewards ?? [];
	if (rewards.length > 0) {
		await notifyDb(
			db,
			steamId,
			{
				body: `New item acquired: ${rewards.join(", ")}. They come from your recruitment drive.`,
				dedupeKey: "recruit_drive_payout",
				kind: "item_received",
				link: LOADOUT_LINK,
			},
			now
		);
	}
	if (news.seasonPass) {
		const { level, waiting } = news.seasonPass;
		await notifyDb(
			db,
			steamId,
			{
				body:
					waiting > 0
						? `You reached season pass level ${level}. ${waiting} ${waiting === 1 ? "reward waits" : "rewards wait"} for you.`
						: `You reached season pass level ${level}.`,
				data: { level },
				dedupeKey: `level_up:season-${news.seasonNumber}:${level}`,
				kind: "level_up",
				link: "/pass",
			},
			now
		);
	}
}

/**
 * The notification part of a sync: the news goes on the merc's bell, and
 * the game server is told how many they have not read. Null when it cannot
 * be worked out; it never costs the merc the sync.
 */
export function syncNotificationNews(
	steamId: string,
	news: SyncNews,
	now: Date
): Effect.Effect<{ unread: number } | null, never, Database> {
	return Effect.gen(function* () {
		const database = yield* Database;
		return yield* database.run(async (db) => {
			await notifySyncNews(db, steamId, news, now);
			return { unread: await readUnreadTotal(db, steamId, now) };
		});
	}).pipe(
		Effect.catchCause(() =>
			Effect.logWarning("Renown could not keep a sync's notifications").pipe(
				Effect.as(null)
			)
		)
	);
}

/**
 * The live game announcements for a heartbeat answer, as the plugin reads
 * them. Left out when they cannot be read: the plugin keeps what it had.
 */
export function heartbeatAnnouncements(now: Date): Effect.Effect<
	{
		announcements?: {
			body: string;
			id: string;
			link: string | null;
			severity: string;
			title: string;
		}[];
	},
	never,
	Database
> {
	return Effect.gen(function* () {
		const database = yield* Database;
		const live = yield* database.run((db) => readGameAnnouncements(db, now));
		return {
			announcements: live.map(({ body, id, link, severity, title }) => ({
				body,
				id,
				link,
				severity,
				title,
			})),
		};
	}).pipe(
		Effect.catchCause(() =>
			Effect.logWarning("Renown could not read the game announcements").pipe(
				Effect.as({})
			)
		)
	);
}

/** Tells the merc whose call-up link brought a recruit in. */
export function notifyRecruitJoined(
	db: Db,
	referrer: { steamId: string | null },
	recruit: { name: string; userId: string },
	now: Date
): Promise<boolean> {
	if (!referrer.steamId) {
		return Promise.resolve(false);
	}
	return notifyDb(
		db,
		referrer.steamId,
		{
			body: `${recruit.name.trim().slice(0, 64) || "A new merc"} enlisted through your call-up.`,
			dedupeKey: `recruit_joined:${recruit.userId}`,
			kind: "recruit_joined",
			link: "/enlist#drive",
		},
		now
	);
}

/** Tells a merc who fought in a community goal how it ended for them. */
export function notifyCommunityGoal(
	db: Db,
	merc: { steamId: string; tier: string | null; xp: number },
	goal: { defeated: boolean; id: string; name: string },
	now: Date
): Promise<boolean> {
	const outcome = goal.defeated
		? "is over: the robots are beaten"
		: "is over: the robots got away";
	const tier = merc.tier ? ` You finished as ${merc.tier}.` : "";
	const xp = merc.xp > 0 ? ` +${merc.xp} XP` : "";
	return notifyDb(
		db,
		merc.steamId,
		{
			body: `${goal.name} ${outcome}.${tier}${xp}`,
			data: { goalId: goal.id },
			dedupeKey: `community_goal:${goal.id}`,
			kind: "community_goal",
			// The fight's results, in its dialog on the Contracts tab.
			link: "/contracts#community-goal",
			title: goal.name,
		},
		now
	);
}
