import { Effect } from "effect";
import type { Db } from "mongodb";

import { Database } from "../services/database";
import { LINK_CODE_TTL_MS } from "./link-code";

// The Discord to Steam links and the one-time codes that make them.
//
// - `renown_discord_link_codes`: one open code per Discord user, under the
//   SHA-256 of its nonce (link-code.ts), never the code. The page only asks:
//   the first Steam account to press Link on it is recorded (`askedBy`), in
//   one atomic update, and no other account can ask on that code after. The
//   link is made in Discord, by the Discord user the code belongs to: taking
//   the code is one atomic update on "theirs, asked by this Steam account,
//   not used and not ended", so a code links at most once, even when two
//   confirms race. Ended codes are dropped an hour later.
// - `renown_discord_links`: one document per Discord user, `_id` the Discord
//   id. A Steam account is linked to at most one Discord user (unique index):
//   linking it again moves it.

export const LINK_CODES = "renown_discord_link_codes";
export const DISCORD_LINKS = "renown_discord_links";

/** How long an ended code is kept, so a replay is told it was used. */
const CODE_KEEP_SECONDS = 3600;

export interface StoredLinkCode {
	_id: string;
	/** When a Steam account pressed Link on the page. */
	askedAt?: Date;
	/** The Steam account that pressed Link on the page, or null for none yet. */
	askedBy: string | null;
	/** That account's name on the site, shown to the Discord user. */
	askedName?: string;
	createdAt: Date;
	/** The Discord username at /link (the @ name), shown on the page. */
	discordHandle?: string;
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
	/** Boosting Renown's Discord server at the last member read
	 *  (member-sync.ts). Earns a cosmetic title, nothing else. */
	booster?: boolean;
	discordHandle?: string;
	discordName: string;
	linkedAt: Date;
	steamId: string;
}

/** A link code as the confirm page may see it. */
export type CodeState =
	| { kind: "open"; code: StoredLinkCode }
	/** Used, ended, replaced by a newer /link, or never made. */
	| { kind: "gone" };

/** The Discord user who ran /link. */
export interface LinkCodeCaller {
	/** The Discord username (the @ name), when Discord sent one. */
	handle: string | null;
	id: string;
	name: string;
}

/** What pressing Link on the page did. */
export type AskState =
	/** This Steam account is the one the Discord user will be shown. */
	| { kind: "asked"; code: StoredLinkCode }
	/** Another Steam account pressed Link on this code first. */
	| { kind: "taken" }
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
	caller: LinkCodeCaller,
	now: number
): Promise<Date> {
	const expiresAt = new Date(now + LINK_CODE_TTL_MS);
	await codes(db).deleteOne({ discordUserId: caller.id, usedAt: null });
	await codes(db).insertOne({
		_id: id,
		askedBy: null,
		createdAt: new Date(now),
		...(caller.handle ? { discordHandle: caller.handle } : {}),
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

/**
 * Records the Steam account that pressed Link on a code's page. The first
 * account to ask keeps the code: the same account may ask again, another one
 * is refused. Nothing is linked here.
 */
export async function askLinkCode(
	db: Db,
	id: string,
	asker: { name: string; steamId: string },
	now: number
): Promise<AskState> {
	const asked = {
		askedAt: new Date(now),
		askedBy: asker.steamId,
		askedName: asker.name,
	};
	const before = await codes(db).findOneAndUpdate(
		{ _id: id, askedBy: null, expiresAt: { $gt: new Date(now) }, usedAt: null },
		{ $set: asked }
	);
	if (before) {
		return { code: { ...before, ...asked }, kind: "asked" };
	}
	const state = await readLinkCode(db, id, now);
	if (state.kind === "gone") {
		return state;
	}
	return state.code.askedBy === asker.steamId
		? { code: state.code, kind: "asked" }
		: { kind: "taken" };
}

/** A Discord user's own open code, or null when they have none. */
export async function openLinkCodeOf(
	db: Db,
	discordUserId: string,
	now: number
): Promise<StoredLinkCode | null> {
	return await codes(db).findOne({
		discordUserId,
		expiresAt: { $gt: new Date(now) },
		usedAt: null,
	});
}

/**
 * The Discord user's yes: takes their own open code, if that Steam account is
 * the one that pressed Link on it, and makes the link. Null when the code is
 * gone or another account asked. The take is atomic, so a code links once.
 */
export async function confirmLinkCode(
	db: Db,
	discordUserId: string,
	steamId: string,
	now: number
): Promise<StoredLinkCode | null> {
	const taken = await codes(db).findOneAndUpdate(
		{
			askedBy: steamId,
			discordUserId,
			expiresAt: { $gt: new Date(now) },
			usedAt: null,
		},
		{ $set: { usedAt: new Date(now), usedBy: steamId } }
	);
	if (taken) {
		await saveDiscordLink(db, taken, steamId, now);
	}
	return taken;
}

/** The Discord user's no: their open code stops working. */
export async function dropLinkCode(
	db: Db,
	discordUserId: string
): Promise<void> {
	await codes(db).deleteOne({ discordUserId, usedAt: null });
}

/** Links a Steam account to a Discord user, moving it off any other one. */
export async function saveDiscordLink(
	db: Db,
	code: Pick<StoredLinkCode, "discordHandle" | "discordName" | "discordUserId">,
	steamId: string,
	now: number
): Promise<void> {
	await links(db).deleteOne({ _id: { $ne: code.discordUserId }, steamId });
	await links(db).updateOne(
		{ _id: code.discordUserId },
		{
			$set: {
				...(code.discordHandle ? { discordHandle: code.discordHandle } : {}),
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
