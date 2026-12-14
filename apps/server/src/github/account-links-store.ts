import { Effect } from "effect";
import type { Db } from "mongodb";

import { COSMETIC_WALLETS, type StoredWallet } from "../bar-store";
import {
	DISCORD_LINKS,
	type StoredDiscordLink,
	saveDiscordLink,
} from "../discord/link-store";
import { Database } from "../services/database";
import { storedUserIds } from "../steam-account";
import {
	type Contributors,
	type GithubReader,
	orgContributors,
	readGithubLogin,
	readOrgContributors,
} from "./contributors";

// GitHub and Discord linked to a merc's account, kept by Steam ID like every
// other record.
//
// - Better Auth writes an `account` row at the end of a GitHub or Discord
//   link (packages/auth lib/social-links.ts). That row is only a hand-off:
//   `settleLinks` reads who it is, keeps it here, and removes the row with
//   its token. So nothing signs in with it, and linking again works.
// - `renown_github_links`: one document per GitHub account, `_id` its GitHub
//   id. A Steam account has at most one (unique index); linking it again
//   moves it, as the Discord bot's /link does. `contributor` says whether it
//   has commits or merged pull requests in the renowntf org; only a GitHub
//   answer (a read, or a signed webhook for a merged pull request) changes it.
// - Discord goes to the Discord bot's own `renown_discord_links`, so the
//   bot's /link and the account page's Link Discord are one link.
// - The Contributor title is earned like any other title (cosmetics-earned.ts
//   grants it). Earned items are never taken back elsewhere, so this file
//   takes it back when the link that earned it is gone or no longer counts.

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
	/** Commits on the default branches of the org's public repos, plus
	 *  pull requests merged into them. */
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

function contributorFields(id: string, contributors: Contributors, at: Date) {
	const contributions = contributors.get(id) ?? 0;
	return { checkedAt: at, contributions, contributor: contributions > 0 };
}

/** True when the merc's linked GitHub has code in the renowntf org. */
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
 * A signed webhook said a pull request by this GitHub account was merged:
 * its link, when it has one, counts at once. Answers the linked Steam ID.
 */
export async function markMergedPull(
	db: Db,
	githubId: string,
	now: Date
): Promise<string | null> {
	const link = await githubLinks(db).findOneAndUpdate(
		{ _id: githubId },
		{
			$inc: { contributions: 1 },
			$set: { checkedAt: now, contributor: true },
		},
		{ returnDocument: "after" }
	);
	return link?.steamId ?? null;
}

async function keepGithub(
	db: Db,
	link: { githubId: string; login: string; steamId: string; userId: string },
	contributors: Contributors | null,
	now: Date
): Promise<void> {
	// A GitHub account linked to another Steam account before moves here.
	const before = await githubLinks(db).findOne({ _id: link.githubId });
	// One GitHub account per Steam account: the newest link wins.
	await githubLinks(db).deleteMany({
		_id: { $ne: link.githubId },
		steamId: link.steamId,
	});
	const checked = contributors
		? contributorFields(link.githubId, contributors, now)
		: null;
	await githubLinks(db).updateOne(
		{ _id: link.githubId },
		{
			$set: {
				linkedAt: now,
				login: link.login,
				steamId: link.steamId,
				userId: link.userId,
				...(checked ?? {}),
			},
			...(checked
				? {}
				: {
						$setOnInsert: {
							checkedAt: null,
							contributions: 0,
							contributor: false,
						},
					}),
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
				const contributors = await orgContributors(reader, now).catch(
					() => null
				);
				await keepGithub(
					db,
					{ githubId: accountId, login, ...user },
					contributors,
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
 * The scheduled check: reads the org's contributors once and sets every
 * linked GitHub account's badge to match. A failed read changes nothing.
 * Answers how many links changed.
 */
export async function syncContributors(
	db: Db,
	github: GithubReader,
	now: number
): Promise<number> {
	const contributors = await readOrgContributors(github);
	const at = new Date(now);
	let changed = 0;
	const lost: string[] = [];
	for (const link of await githubLinks(db).find({}).toArray()) {
		const fields = contributorFields(link._id, contributors, at);
		await githubLinks(db).updateOne({ _id: link._id }, { $set: fields });
		if (fields.contributor !== link.contributor) {
			changed++;
		}
		if (!fields.contributor) {
			lost.push(link.steamId);
		}
	}
	await matchContributorTitle(db, lost, at);
	return changed;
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

/** The index, created in the background at start. */
export const ensureAccountLinkIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) => githubLinks(db).createIndex({ steamId: 1 }, { unique: true }))
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the GitHub link index")
			),
			Effect.orElseSucceed(() => undefined)
		);
});
