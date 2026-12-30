import { Effect } from "effect";
import type { Db } from "mongodb";

import { recordItemChange } from "../account-history/item-changes";
import { COSMETIC_WALLETS, type StoredWallet } from "../bar-store";
import {
	DISCORD_LINKS,
	type StoredDiscordLink,
	saveDiscordLink,
} from "../discord/link-store";
import { Database } from "../services/database";
import { storedUserIds } from "../steam-account";
import { type GithubReader, readGithubLogin } from "./contributors";
import { ensureMergedPullIndexes, mergedPullCount } from "./merged-pulls";

// GitHub and Discord linked to a merc's account, kept by Steam ID like every
// other record.
//
// - Better Auth writes an `account` row at the end of a GitHub link
//   (packages/auth lib/social-links.ts). That row is only a hand-off:
//   `settleLinks` reads who it is, keeps it here, and removes the row with
//   its token. So nothing signs in with it, and linking again works.
// - `renown_github_links`: one document per GitHub account, `_id` its GitHub
//   id. A Steam account has at most one (unique index); linking it again
//   moves it, as the Discord bot's /link does. `contributor` says whether it
//   has a merged pull request in renowntf/renown (github/merged-pulls.ts).
// - Discord links through the bot's /link into `renown_discord_links`. A
//   Discord hand-off row left from before is still kept there.
// - The Contributor title is earned like any other title (cosmetics-earned.ts
//   grants it). Earned items are never taken back elsewhere, so this file
//   takes it back when the link that earned it is gone or no longer counts.
//   The title follows the GitHub account: moving the link moves the title.

export const GITHUB_LINKS = "renown_github_links";
/** The earned title a contributor's linked GitHub account brings. */
export const CONTRIBUTOR_TITLE = "title-contributor";
/** The earned title a linked Discord account boosting the server brings. */
export const BOOSTER_TITLE = "title-server-booster";
const ACCOUNTS = "account";
const LINKED = ["github", "discord"] as const;

export interface StoredGithubLink {
	/** The GitHub user id. */
	_id: string;
	checkedAt: Date | null;
	/** Pull requests merged into renowntf/renown. */
	contributions: number;
	contributor: boolean;
	linkedAt: Date;
	login: string | null;
	steamId: string;
	userId: string;
}

type HandOffRow = {
	_id: unknown;
	accessToken?: string | null;
	accountId?: string;
	providerId?: string;
};

function githubLinks(db: Db) {
	return db.collection<StoredGithubLink>(GITHUB_LINKS);
}

/** Reads the Discord name an OAuth token belongs to. */
export async function readDiscordName(
	fetchImpl: GithubReader["fetch"],
	accessToken: string
): Promise<string | null> {
	const response = await fetchImpl("https://discord.com/api/v10/users/@me", {
		headers: { authorization: `Bearer ${accessToken}` },
		signal: AbortSignal.timeout(10_000),
	});
	if (!response.ok) {
		throw new Error(`Discord answered ${response.status}`);
	}
	const body = (await response.json()) as {
		global_name?: unknown;
		username?: unknown;
	};
	const name =
		typeof body.global_name === "string" && body.global_name.trim()
			? body.global_name
			: body.username;
	return typeof name === "string" && name.trim()
		? name.trim().slice(0, 64)
		: null;
}

/** A GitHub account's badge, from the merged pull requests kept for it. */
async function contributorFields(db: Db, githubId: string, at: Date) {
	const contributions = await mergedPullCount(db, githubId);
	return { checkedAt: at, contributions, contributor: contributions > 0 };
}

/** True when the merc's linked GitHub has a merged pull request in Renown. */
export async function isContributor(db: Db, steamId: string): Promise<boolean> {
	return (
		(await githubLinks(db).countDocuments(
			{ contributor: true, steamId },
			{ limit: 1 }
		)) > 0
	);
}

/** True when the merc's linked Discord account boosts Renown's server, as
 *  the last member read found (discord/member-sync.ts). */
export async function isBooster(db: Db, steamId: string): Promise<boolean> {
	return (
		(await db
			.collection<StoredDiscordLink>(DISCORD_LINKS)
			.countDocuments({ booster: true, steamId }, { limit: 1 })) > 0
	);
}

/** Takes an earned title back from a merc, and off them if worn. */
export async function takeBackTitle(
	db: Db,
	steamId: string,
	titleId: string,
	now: Date
): Promise<void> {
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	if (await wallets.findOne({ _id: steamId, owned: titleId })) {
		await recordItemChange(db, {
			amount: -1,
			at: now,
			itemId: titleId,
			reason: "The linked account no longer earns it",
			source: "Linked accounts",
			steamId,
		});
	}
	await wallets.updateOne(
		{ _id: steamId, owned: titleId },
		{ $pull: { owned: titleId }, $set: { updatedAt: now } }
	);
	await wallets.updateOne(
		{ _id: steamId, "equipped.title": titleId },
		{ $set: { "equipped.title": null, updatedAt: now } }
	);
}

/**
 * Takes the Contributor title back, and off, from each merc whose GitHub link
 * no longer counts. A merc who still counts keeps it.
 */
export async function matchContributorTitle(
	db: Db,
	steamIds: readonly string[],
	now: Date
): Promise<void> {
	for (const steamId of new Set(steamIds)) {
		if (!(await isContributor(db, steamId))) {
			await takeBackTitle(db, steamId, CONTRIBUTOR_TITLE, now);
		}
	}
}

/**
 * Sets a GitHub account's link, when it has one, to the merged pull requests
 * kept for it (after a signed webhook kept one). Answers the linked Steam ID
 * and whether it counts now.
 */
export async function refreshGithubLink(
	db: Db,
	githubId: string,
	now: Date
): Promise<{ contributor: boolean; steamId: string } | null> {
	const fields = await contributorFields(db, githubId, now);
	const link = await githubLinks(db).findOneAndUpdate(
		{ _id: githubId },
		{ $set: fields },
		{ returnDocument: "after" }
	);
	return link
		? { contributor: fields.contributor, steamId: link.steamId }
		: null;
}

async function keepGithub(
	db: Db,
	link: { githubId: string; login: string; steamId: string; userId: string },
	now: Date
): Promise<void> {
	// A GitHub account linked to another Steam account before moves here.
	const before = await githubLinks(db).findOne({ _id: link.githubId });
	// One GitHub account per Steam account: the newest link wins.
	await githubLinks(db).deleteMany({
		_id: { $ne: link.githubId },
		steamId: link.steamId,
	});
	await githubLinks(db).updateOne(
		{ _id: link.githubId },
		{
			$set: {
				linkedAt: now,
				login: link.login,
				steamId: link.steamId,
				userId: link.userId,
				...(await contributorFields(db, link.githubId, now)),
			},
		},
		{ upsert: true }
	);
	await matchContributorTitle(
		db,
		before?.steamId ? [before.steamId, link.steamId] : [link.steamId],
		now
	);
}

/**
 * Keeps the GitHub and Discord accounts an account just linked, then removes
 * Better Auth's hand-off rows. A provider that does not answer leaves its row
 * for the next try. Answers how many links it kept.
 */
export async function settleLinks(
	db: Db,
	user: { steamId: string; userId: string },
	reader: GithubReader,
	now: number
): Promise<number> {
	const rows = await db
		.collection<HandOffRow>(ACCOUNTS)
		.find({
			providerId: { $in: [...LINKED] },
			userId: { $in: storedUserIds(user.userId) },
		})
		.toArray();
	let kept = 0;
	for (const row of rows) {
		const accountId = row.accountId;
		if (typeof accountId !== "string" || !accountId) {
			continue;
		}
		try {
			if (row.providerId === "github") {
				const login = await readGithubLogin(reader, accountId);
				if (!login) {
					// GitHub has no such account any more: nothing to keep.
					await db.collection<HandOffRow>(ACCOUNTS).deleteOne({ _id: row._id });
					continue;
				}
				await keepGithub(
					db,
					{ githubId: accountId, login, ...user },
					new Date(now)
				);
			} else {
				const name = row.accessToken
					? await readDiscordName(reader.fetch, row.accessToken)
					: null;
				if (!name) {
					await db.collection<HandOffRow>(ACCOUNTS).deleteOne({ _id: row._id });
					continue;
				}
				await saveDiscordLink(
					db,
					{ discordName: name, discordUserId: accountId },
					user.steamId,
					now
				);
			}
		} catch {
			// GitHub or Discord did not answer: the row waits for the next try.
			continue;
		}
		await db.collection<HandOffRow>(ACCOUNTS).deleteOne({ _id: row._id });
		kept++;
	}
	return kept;
}

export interface MercLinks {
	discord: { name: string } | null;
	github: { contributor: boolean; login: string } | null;
}

/** A merc's linked GitHub and Discord, as anyone may see them. */
export async function readMercLinks(
	db: Db,
	steamId: string
): Promise<MercLinks> {
	const [github, discord] = await Promise.all([
		githubLinks(db).findOne({ steamId }),
		db.collection<StoredDiscordLink>(DISCORD_LINKS).findOne({ steamId }),
	]);
	return {
		discord: discord ? { name: discord.discordName } : null,
		github: github?.login
			? { contributor: github.contributor, login: github.login }
			: null,
	};
}

/** Unlinks GitHub or Discord, with any hand-off row left. Unlinking GitHub
 *  takes the Contributor title back; unlinking Discord, the Server Booster
 *  title (its roles go in discord/member-sync.ts). */
export async function unlinkProvider(
	db: Db,
	provider: (typeof LINKED)[number],
	user: { steamId: string; userId: string },
	now: Date
): Promise<boolean> {
	const handOff = await db.collection(ACCOUNTS).deleteMany({
		providerId: provider,
		userId: { $in: storedUserIds(user.userId) },
	});
	const removed =
		provider === "github"
			? await githubLinks(db).deleteMany({ steamId: user.steamId })
			: await db
					.collection<StoredDiscordLink>(DISCORD_LINKS)
					.deleteMany({ steamId: user.steamId });
	if (provider === "github") {
		await matchContributorTitle(db, [user.steamId], now);
	} else {
		await takeBackTitle(db, user.steamId, BOOSTER_TITLE, now);
	}
	return removed.deletedCount > 0 || handOff.deletedCount > 0;
}

/**
 * Sets every linked GitHub account's badge to the merged pull requests kept
 * for it, and takes the title back where the badge is gone. Answers the
 * Steam IDs whose link counts now and did not before.
 */
export async function matchContributors(
	db: Db,
	now: number
): Promise<string[]> {
	const at = new Date(now);
	const gained: string[] = [];
	const lost: string[] = [];
	for (const link of await githubLinks(db).find({}).toArray()) {
		const fields = await contributorFields(db, link._id, at);
		await githubLinks(db).updateOne({ _id: link._id }, { $set: fields });
		if (fields.contributor && !link.contributor) {
			gained.push(link.steamId);
		}
		if (!fields.contributor) {
			lost.push(link.steamId);
		}
	}
	await matchContributorTitle(db, lost, at);
	return gained;
}

/**
 * Settles every hand-off row an account left, for mercs who linked and did
 * not come back to the account page. Answers how many links it kept.
 */
export async function settleAllLinks(
	db: Db,
	reader: GithubReader,
	now: number
): Promise<number> {
	const userIds = await db
		.collection<{ userId: unknown }>(ACCOUNTS)
		.distinct("userId", { providerId: { $in: [...LINKED] } });
	let kept = 0;
	for (const stored of userIds) {
		const userId = String(stored);
		const steam = await db.collection<HandOffRow>(ACCOUNTS).findOne({
			providerId: "steam",
			userId: { $in: storedUserIds(userId) },
		});
		if (
			typeof steam?.accountId === "string" &&
			/^[0-9]{17}$/.test(steam.accountId)
		) {
			kept += await settleLinks(
				db,
				{ steamId: steam.accountId, userId },
				reader,
				now
			);
		}
	}
	return kept;
}

/** The indexes, created in the background at start. */
export const ensureAccountLinkIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			await githubLinks(db).createIndex({ steamId: 1 }, { unique: true });
			await ensureMergedPullIndexes(db);
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the GitHub link index")
			),
			Effect.orElseSucceed(() => undefined)
		);
});
