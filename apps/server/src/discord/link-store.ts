import { Effect } from "effect";
import type { Db } from "mongodb";

import { Database } from "../services/database";
import { LINK_CODE_TTL_MS } from "./link-code";

// The Discord to Steam links and the one-time codes that make them.
//
// - `renown_discord_link_codes`: one open code per Discord user, under the
//   SHA-256 of its nonce (link-code.ts), never the code. Taking a code is one
//   atomic update on "not used and not ended", so a code links at most once,
//   even when two confirms race. Ended codes are dropped an hour later.
// - `renown_discord_links`: one document per Discord user, `_id` the Discord
//   id. A Steam account is linked to at most one Discord user (unique index):
//   linking it again moves it.

export const LINK_CODES = "renown_discord_link_codes";
export const DISCORD_LINKS = "renown_discord_links";

/** How long an ended code is kept, so a replay is told it was used. */
const CODE_KEEP_SECONDS = 3600;

export interface StoredLinkCode {
	_id: string;
	createdAt: Date;
	/** The Discord name at /link, shown on the confirm page. */
	discordName: string;
	discordUserId: string;
	expiresAt: Date;
	usedAt: Date | null;
	/** The Steam account the code linked. */
	usedBy?: string;
}

export interface StoredDiscordLink {
	/** The Discord user id. */
	_id: string;
	discordName: string;
	linkedAt: Date;
	steamId: string;
}

/** A link code as the confirm page may see it. */
export type CodeState =
	| { kind: "open"; code: StoredLinkCode }
	/** Used, ended, replaced by a newer /link, or never made. */
	| { kind: "gone" };

function codes(db: Db) {
	return db.collection<StoredLinkCode>(LINK_CODES);
}

function links(db: Db) {
	return db.collection<StoredDiscordLink>(DISCORD_LINKS);
}

/**
 * Stores a new code for a Discord user and drops any open one they had, so
 * only the newest /link page works. Answers when it ends.
 */
export async function saveLinkCode(
	db: Db,
	id: string,
	caller: { id: string; name: string },
	now: number
): Promise<Date> {
	const expiresAt = new Date(now + LINK_CODE_TTL_MS);
	await codes(db).deleteOne({ discordUserId: caller.id, usedAt: null });
	await codes(db).insertOne({
		_id: id,
		createdAt: new Date(now),
		discordName: caller.name,
		discordUserId: caller.id,
		expiresAt,
		usedAt: null,
	});
	return expiresAt;
}

/** A code's state, without taking it. */
export async function readLinkCode(
	db: Db,
	id: string,
	now: number
): Promise<CodeState> {
	const code = await codes(db).findOne({ _id: id });
	return code && code.usedAt === null && code.expiresAt.getTime() > now
		? { code, kind: "open" }
		: { kind: "gone" };
}

/** Takes an open code for a Steam account: null when it is gone. */
export async function takeLinkCode(
	db: Db,
	id: string,
	steamId: string,
	now: number
): Promise<StoredLinkCode | null> {
	return await codes(db).findOneAndUpdate(
		{ _id: id, expiresAt: { $gt: new Date(now) }, usedAt: null },
		{ $set: { usedAt: new Date(now), usedBy: steamId } }
	);
}

/** Links a Steam account to a Discord user, moving it off any other one. */
export async function saveDiscordLink(
	db: Db,
	code: Pick<StoredLinkCode, "discordName" | "discordUserId">,
	steamId: string,
	now: number
): Promise<void> {
	await links(db).deleteOne({ _id: { $ne: code.discordUserId }, steamId });
	await links(db).updateOne(
		{ _id: code.discordUserId },
		{
			$set: {
				discordName: code.discordName,
				linkedAt: new Date(now),
				steamId,
			},
		},
		{ upsert: true }
	);
}

export async function linkedSteamIdOf(
	db: Db,
	discordUserId: string
): Promise<string | null> {
	return (await links(db).findOne({ _id: discordUserId }))?.steamId ?? null;
}

/** The Discord user a Steam account is linked to, or null. */
export async function discordLinkOfSteamId(
	db: Db,
	steamId: string
): Promise<StoredDiscordLink | null> {
	return await links(db).findOne({ steamId });
}

export async function removeDiscordLink(
	db: Db,
	discordUserId: string
): Promise<boolean> {
	return (await links(db).deleteOne({ _id: discordUserId })).deletedCount > 0;
}

/** Removes a Steam account's link, from the site. */
export async function removeLinkOfSteamId(
	db: Db,
	steamId: string
): Promise<boolean> {
	return (await links(db).deleteOne({ steamId })).deletedCount > 0;
}

/** The indexes, created in the background at start. */
export const ensureDiscordIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			await codes(db).createIndex(
				{ expiresAt: 1 },
				{ expireAfterSeconds: CODE_KEEP_SECONDS }
			);
			await codes(db).createIndex({ discordUserId: 1, usedAt: 1 });
			await links(db).createIndex({ steamId: 1 }, { unique: true });
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the Discord link indexes")
			),
			Effect.orElseSucceed(() => undefined)
		);
});
