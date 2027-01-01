import type { TradePlayer } from "@renown/game-data";
import type { Db } from "mongodb";

import { whole } from "../lib/stored-values";
import { latestProgressOf, XP_FIELDS } from "../progress-reads";
import { storedUserIds } from "../steam-account";
import { type StoredUser, userName } from "../staff-users";
import { steamAvatar } from "../steam-avatar";
import { readBoardSummaries } from "../steam-friends";
import { onlineAmong } from "./presence";

// Mercs as the trading post shows them. The board asks every few seconds, so
// what changes slowly (name, picture, level) is kept for five minutes.

const KEEP_MS = 5 * 60_000;
const KEEP_MAX = 5000;

type KnownPlayer = Omit<TradePlayer, "online">;

const known = new Map<string, { at: number; player: KnownPlayer }>();

/** Empties what is kept, for tests. */
export function forgetTradePlayers(): void {
	known.clear();
}

async function usersOf(
	db: Db,
	steamIds: readonly string[]
): Promise<Map<string, StoredUser & { image?: unknown }>> {
	const accounts = await db
		.collection<{ accountId: string; providerId: string; userId: unknown }>(
			"account"
		)
		.find({ accountId: { $in: [...steamIds] }, providerId: "steam" })
		.toArray();
	const users = await db
		.collection<StoredUser & { image?: unknown }>("user")
		.find({
			_id: {
				$in: accounts.flatMap((row) => storedUserIds(String(row.userId))),
			},
		})
		.toArray();
	const byId = new Map(users.map((user) => [String(user._id), user]));
	const found = new Map<string, StoredUser & { image?: unknown }>();
	for (const { accountId, userId } of accounts) {
		const user = byId.get(String(userId));
		if (user) {
			found.set(accountId, user);
		}
	}
	return found;
}

async function learn(
	db: Db,
	steamIds: readonly string[],
	now: Date
): Promise<void> {
	const [users, progress, summaries] = await Promise.all([
		usersOf(db, steamIds),
		latestProgressOf(db, steamIds, undefined, XP_FIELDS),
		readBoardSummaries(steamIds, now.getTime()),
	]);
	if (known.size > KEEP_MAX) {
		known.clear();
	}
	for (const id of steamIds) {
		const user = users.get(id);
		const summary = summaries.get(id);
		known.set(id, {
			at: now.getTime(),
			player: {
				avatarUrl: summary?.image ?? steamAvatar(user?.image),
				displayName:
					(user && userName(user)) ||
					summary?.displayName ||
					`Merc ${id.slice(-6)}`,
				id,
				seasonLevel: whole(progress.get(id)?.xp?.seasonPassLevel) || null,
			},
		});
	}
}

/** The mercs with these Steam ids, each with whether they are on the site. */
export async function tradePlayers(
	db: Db,
	steamIds: readonly string[],
	now: Date
): Promise<Map<string, TradePlayer>> {
	const ids = [...new Set(steamIds)];
	const missing = ids.filter((id) => {
		const age = now.getTime() - (known.get(id)?.at ?? 0);
		return !(age >= 0 && age < KEEP_MS);
	});
	const [online] = await Promise.all([
		onlineAmong(db, ids, now),
		missing.length > 0 ? learn(db, missing, now) : null,
	]);
	const players = new Map<string, TradePlayer>();
	for (const id of ids) {
		const player = known.get(id)?.player;
		if (player) {
			players.set(id, { ...player, online: online.has(id) });
		}
	}
	return players;
}

export async function tradePlayer(
	db: Db,
	steamId: string,
	now: Date
): Promise<TradePlayer> {
	return (
		(await tradePlayers(db, [steamId], now)).get(steamId) ?? {
			avatarUrl: null,
			displayName: `Merc ${steamId.slice(-6)}`,
			id: steamId,
			online: false,
			seasonLevel: null,
		}
	);
}
