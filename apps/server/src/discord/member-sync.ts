import type { Db } from "mongodb";

import {
	BOOSTER_TITLE,
	GITHUB_LINKS,
	takeBackTitle,
} from "../github/account-links-store";
import { adminSteamIds } from "../steam-account";
import {
	type DiscordBot,
	type GuildMember,
	type ManagedRole,
	planRoles,
	type RolePlan,
	readGuildMember,
	setManagedRoles,
} from "./guild-roles";
import { DISCORD_LINKS, type StoredDiscordLink } from "./link-store";

// Linked Discord accounts and Renown's Discord server, kept in step:
//
// - Renown to Discord: a linked merc holds "Renown Contributor" while their
//   linked GitHub counts (github/account-links-store.ts) and "Renown Staff"
//   while their site account has the admin role. Nothing else is given, and
//   roles Renown does not manage are never touched.
// - Discord to Renown: only a server boost is read back, into the link's
//   `booster`, and it earns the Server Booster title. No Discord role ever
//   grants anything on the site.
// - `renown_discord_synced`: what each Discord user was last given, with the
//   Steam ID it was for. A user who unlinks or moves is still in it, so the
//   next round takes their roles and that Steam account's booster title back.

export const DISCORD_SYNCED = "renown_discord_synced";

interface StoredSynced {
	/** The Discord user id. */
	_id: string;
	booster: boolean;
	roles: ManagedRole[];
	steamId: string | null;
	syncedAt: Date;
}

/** Which members a round looks at: everyone, one Discord user, or the
 *  Discord user linked (now or last round) to one Steam account. */
export type SyncScope =
	| { all: true }
	| { discordUserId: string }
	| { steamId: string };

export interface MemberSyncResult {
	/** Roles given or taken this round. */
	changed: number;
	/** Members looked at. */
	members: number;
	/** Managed role names the bot cannot give (missing, or above its role). */
	missing: string[];
}

function filterOf(scope: SyncScope): Record<string, unknown> {
	if ("discordUserId" in scope) {
		return { _id: scope.discordUserId };
	}
	return "steamId" in scope ? { steamId: scope.steamId } : {};
}

async function contributorSteamIds(
	db: Db,
	steamIds: readonly string[]
): Promise<Set<string>> {
	const rows = await db
		.collection<{ steamId: string }>(GITHUB_LINKS)
		.find({ contributor: true, steamId: { $in: [...steamIds] } })
		.toArray();
	return new Set(rows.map((row) => row.steamId));
}

interface MemberTurn {
	at: Date;
	last: StoredSynced | null;
	link: StoredDiscordLink | null;
	userId: string;
	want: Partial<Record<ManagedRole, boolean>>;
}

/** The managed roles a member holds from Renown after this turn. Unknown
 *  while the bot may not give roles, so the last answer is kept. */
function heldAfter(
	turn: MemberTurn,
	member: GuildMember | null,
	plan: RolePlan
): ManagedRole[] {
	if (!member) {
		return [];
	}
	if (!plan.canManage) {
		return turn.last?.roles ?? [];
	}
	return (Object.keys(turn.want) as ManagedRole[]).filter(
		(key) => turn.want[key] && plan.ids[key]
	);
}

/** One member's turn of a round. Answers how many roles changed. */
async function syncMember(
	db: Db,
	bot: DiscordBot,
	plan: RolePlan,
	turn: MemberTurn
): Promise<number> {
	const { at, last, link, userId } = turn;
	let member: GuildMember | null;
	let changed = 0;
	try {
		member = await readGuildMember(bot, userId);
		if (member && plan.canManage) {
			changed = await setManagedRoles(
				bot,
				plan,
				userId,
				member.roles,
				turn.want
			);
		}
	} catch {
		// Discord did not answer: the next round tries again.
		return 0;
	}
	const booster = link !== null && member?.booster === true;
	if (link && link.booster !== booster) {
		await db
			.collection<StoredDiscordLink>(DISCORD_LINKS)
			.updateOne({ _id: userId }, { $set: { booster } });
	}
	// A boost that ended, or a link that moved or went: the title goes.
	if (link && !booster) {
		await takeBackTitle(db, link.steamId, BOOSTER_TITLE, at);
	}
	if (last?.steamId && last.steamId !== link?.steamId) {
		await takeBackTitle(db, last.steamId, BOOSTER_TITLE, at);
	}
	const roles = heldAfter(turn, member, plan);
	const records = db.collection<StoredSynced>(DISCORD_SYNCED);
	if (link) {
		await records.updateOne(
			{ _id: userId },
			{ $set: { booster, roles, steamId: link.steamId, syncedAt: at } },
			{ upsert: true }
		);
	} else if (roles.length === 0) {
		await records.deleteOne({ _id: userId });
	} else {
		await records.updateOne(
			{ _id: userId },
			{ $set: { booster, steamId: null, syncedAt: at } }
		);
	}
	return changed;
}

/**
 * One round: reads each member in scope, sets their boost, gives and takes
 * the managed roles, and takes the booster title back where it no longer
 * holds. A member Discord does not answer for is left for the next round.
 */
export async function syncDiscordMembers(
	db: Db,
	bot: DiscordBot,
	scope: SyncScope,
	now: number
): Promise<MemberSyncResult> {
	const filter = filterOf(scope);
	const links = await db
		.collection<StoredDiscordLink>(DISCORD_LINKS)
		.find(filter)
		.toArray();
	const synced = await db
		.collection<StoredSynced>(DISCORD_SYNCED)
		.find(filter)
		.toArray();
	if ("steamId" in scope || "discordUserId" in scope) {
		// The other side of a pair found by one key.
		const ids = [...new Set([...links, ...synced].map((row) => row._id))];
		links.push(
			...(
				await db
					.collection<StoredDiscordLink>(DISCORD_LINKS)
					.find({ _id: { $in: ids } })
					.toArray()
			).filter((row) => !links.some((known) => known._id === row._id))
		);
		synced.push(
			...(
				await db
					.collection<StoredSynced>(DISCORD_SYNCED)
					.find({ _id: { $in: ids } })
					.toArray()
			).filter((row) => !synced.some((known) => known._id === row._id))
		);
	}
	const linkOf = new Map(links.map((row) => [row._id, row]));
	const lastOf = new Map(synced.map((row) => [row._id, row]));
	const userIds = [...new Set([...linkOf.keys(), ...lastOf.keys()])];
	if (userIds.length === 0) {
		return { changed: 0, members: 0, missing: [] };
	}
	const steamIds = links.map((row) => row.steamId);
	const [plan, admins, contributors] = await Promise.all([
		planRoles(bot),
		adminSteamIds(db, steamIds),
		contributorSteamIds(db, steamIds),
	]);
	const at = new Date(now);
	let changed = 0;
	for (const userId of userIds) {
		const link = linkOf.get(userId) ?? null;
		const want: Partial<Record<ManagedRole, boolean>> = link
			? {
					contributor: contributors.has(link.steamId),
					staff: admins.has(link.steamId),
				}
			: {};
		// One member at a time: Discord's rate limits are per route.
		changed += await syncMember(db, bot, plan, {
			at,
			last: lastOf.get(userId) ?? null,
			link,
			userId,
			want,
		});
	}
	return { changed, members: userIds.length, missing: plan.missing };
}
