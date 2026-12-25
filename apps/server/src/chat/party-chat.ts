import {
	CHAT_KEEP_DAYS,
	CHAT_PAGE_SIZE,
	CHAT_REPEAT_MS,
	type ChatLine,
	PARTY_CHAT_EVENTS,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { publishEvent } from "../events";
import { PARTIES, type StoredParty } from "../party-rules";
import { Database } from "../services/database";
import { type BadgeRules, readChatBadges } from "./chat-badges";
import {
	type ChatPoster,
	type ChatPostResult,
	emoteRefusal,
	muteRefusal,
	withChatTurn,
} from "./chat-post";
import { nextChatId, publicChatLine, type StoredChatLine } from "./chat-store";

// The party chat (game-data party-chat.ts): one document per line in
// `renown_party_chat_lines`, kept by party, removed by MongoDB at
// `keepUntil` like a global line. A line is pushed on `party:<partyId>`,
// which only the party's members may follow (events/access.ts). A member
// reads the lines written since they joined, never older ones. The checks
// are the global chat's (chat-post.ts): the same text rules, the same rate
// limit, mutes and bans; there are no mentions, replies or notices here.

export const PARTY_CHAT_LINES = "renown_party_chat_lines";

const KEEP_MS = CHAT_KEEP_DAYS * 86_400_000;

export interface StoredPartyChatLine extends StoredChatLine {
	partyId: string;
}

/** A merc's place in a party: which one, and since when. */
export interface PartySeat {
	joinedAt: Date;
	partyId: string;
}

function lines(db: Db) {
	return db.collection<StoredPartyChatLine>(PARTY_CHAT_LINES);
}

/** The party a merc is in now, or null for a merc on their own. */
export async function findPartySeat(
	db: Db,
	steamId: string,
	now: Date
): Promise<PartySeat | null> {
	const party = await db
		.collection<StoredParty>(PARTIES)
		.findOne({ memberIds: steamId });
	if (!party || party.expiresAt.getTime() <= now.getTime()) {
		return null;
	}
	const member = party.members.find((one) => one.steamId === steamId);
	return member ? { joinedAt: member.joinedAt, partyId: party._id } : null;
}

/** The party's newest lines a member may read, before `before`, oldest first. */
export async function readPartyChatPage(
	db: Db,
	seat: PartySeat,
	before: string | null,
	limit = CHAT_PAGE_SIZE
): Promise<{ hasOlder: boolean; lines: ChatLine[] }> {
	const found = await lines(db)
		.find({
			at: { $gte: seat.joinedAt },
			partyId: seat.partyId,
			...(before ? { _id: { $lt: before } } : {}),
		})
		.sort({ _id: -1 })
		.limit(limit + 1)
		.toArray();
	return {
		hasOlder: found.length > limit,
		lines: found.slice(0, limit).reverse().map(publicChatLine),
	};
}

/** Writes a member's line and pushes it to the party, or says why not. */
export function postPartyChatLine(
	db: Db,
	poster: ChatPoster,
	seat: PartySeat,
	text: string,
	context: BadgeRules,
	now: Date
): Promise<ChatPostResult> {
	return withChatTurn(poster, text, now, async (clean) => {
		const { steamId } = poster.author;
		const muted = await muteRefusal(db, steamId, now);
		if (muted) {
			return muted;
		}
		const unclaimed = await emoteRefusal(db, steamId, clean);
		if (unclaimed) {
			return unclaimed;
		}
		const at = now.getTime();
		const [last] = await lines(db)
			.find({ "author.steamId": steamId, partyId: seat.partyId })
			.sort({ _id: -1 })
			.limit(1)
			.toArray();
		if (
			last &&
			last.text === clean &&
			at - last.at.getTime() < CHAT_REPEAT_MS
		) {
			return {
				refusal: { error: "You just said that", reason: "invalid" },
				status: 400,
			};
		}
		const badges = await readChatBadges(
			db,
			{ classId: null, role: poster.role, steamId },
			context,
			at
		);
		const doc: StoredPartyChatLine = {
			_id: nextChatId(at),
			at: now,
			author: poster.author,
			badges,
			keepUntil: new Date(at + KEEP_MS),
			kind: "player",
			mentions: [],
			partyId: seat.partyId,
			replyTo: null,
			source: poster.source,
			system: null,
			text: clean,
		};
		await lines(db).insertOne(doc);
		const line = publicChatLine(doc);
		publishEvent(`party:${seat.partyId}`, PARTY_CHAT_EVENTS.line, line);
		return { line };
	});
}

export const ensurePartyChatIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database.run(async (db) => {
		await lines(db).createIndex({ keepUntil: 1 }, { expireAfterSeconds: 0 });
		await lines(db).createIndex({ partyId: 1, _id: -1 });
		await lines(db).createIndex({ "author.steamId": 1, partyId: 1, _id: -1 });
	});
}).pipe(Effect.ignore);
