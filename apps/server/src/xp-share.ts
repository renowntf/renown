import type { Db } from "mongodb";

import { contractShare, readServerRows } from "./contract-share";
import { LEVELS_COLLECTION, levelFiguresOf } from "./levels-store";
import { mergeServerProgress, XP_FIELDS } from "./progress-reads";
import { idsOfServer } from "./renamed-servers";

// One level on every game server (#133): each server keeps its own XP for a
// merc, so every sync answer tells it what the OTHER servers hold. The server
// adds that to its own count for the level it shows, and never reports it
// back, or it would be counted twice.

export interface XpShare {
	careerXp: number;
	classXp: Record<string, number>;
	/** The season `seasonXp` counts in. */
	seasonNumber: number;
	seasonXp: number;
}

export const noXpShare = (seasonNumber: number): XpShare => ({
	careerXp: 0,
	classXp: {},
	seasonNumber,
	seasonXp: 0,
});

/** What a sync answer tells one server about the merc's other servers. */
export interface ServerShare {
	/** The contract counts to go on from (contract-share.ts). */
	contracts: ReturnType<typeof contractShare>;
	xp: XpShare;
}

/** What a merc's other game servers hold, from one read of their rows. */
export async function readServerShare(
	db: Db,
	{
		contracts,
		serverId,
		steamId,
	}: {
		contracts: Parameters<typeof contractShare>[0];
		serverId: string;
		steamId: string;
	},
	seasonNumber: number
): Promise<ServerShare> {
	const [rows, levels] = await Promise.all([
		readServerRows(db, steamId, serverId, { ...XP_FIELDS, contracts: 1 }),
		db
			.collection<{ _id: string; servers?: Record<string, unknown> }>(
				LEVELS_COLLECTION
			)
			.findOne({ _id: steamId }),
	]);
	const others = mergeServerProgress(rows, { seasonNumber });
	const own = idsOfServer(serverId);
	const servers = Object.fromEntries(
		Object.entries(levels?.servers ?? {}).filter(([id]) => !own.includes(id))
	);
	const { classXp } = levelFiguresOf({ servers }, null);
	const career = others?.xp?.career;
	const season =
		others?.seasonNumber === seasonNumber ? others.xp?.season : undefined;
	return {
		contracts: contractShare(contracts, rows),
		xp: {
			careerXp: typeof career === "number" ? career : 0,
			classXp,
			seasonNumber,
			seasonXp: typeof season === "number" ? season : 0,
		},
	};
}
