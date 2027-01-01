import type { Db } from "mongodb";

import type { StoredServerProgress } from "./domain";
import { idsOfServer } from "./renamed-servers";

// One contract count per merc, on every game server.
//
// Each game server keeps its own contract progress (the plugin's SQLite) and
// reports it with every sync, one row per server and merc in
// `renown_server_progress`. A merc who plays on two servers would have two
// counts that never meet. So:
//
// - The site shows, for each contract, the best count any server reports in
//   the newest period (bestServerContracts), while that period runs
//   (runningContracts).
// - A sync answer carries the counts the merc's other servers are ahead on
//   (contractShare). The game server raises its own count to that one plus
//   what the merc earned there since they joined (contracts_share.inc), so a
//   count goes on from where the merc left it on any server.
//
// Only the same contract in the same period is shared: a server whose daily
// or weekly period turned is not raised by last period's count. A server's
// own row is never shared back to it, or a count would be added twice.

/** One contract as a game server reports it. */
export interface SharedContract {
	completed: boolean;
	id: string;
	period: number;
	progress: number;
}

/** Most shared counts one sync answer carries; the rest come with the next. */
export const CONTRACT_SHARE_MAX = 128;

/** Most server rows read for one merc. */
const SERVER_ROWS_MAX = 32;

/** Whether a reported count is taken, by its contract and named period. */
type CountsIn = (id: string, period: number | undefined) => boolean;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function whole(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.floor(value))
		: null;
}

/** The contracts of one server row, the malformed ones left out. */
function rowContracts(row: unknown, countsIn: CountsIn): SharedContract[] {
	const contracts = isRecord(row) ? row.contracts : undefined;
	if (!Array.isArray(contracts)) {
		return [];
	}
	return contracts.flatMap((entry): SharedContract[] => {
		if (!(isRecord(entry) && typeof entry.id === "string")) {
			return [];
		}
		const progress = whole(entry.progress);
		const period = whole(entry.period);
		if (progress === null || !countsIn(entry.id, period ?? undefined)) {
			return [];
		}
		return [
			{
				completed: entry.completed === true,
				id: entry.id,
				period: period ?? 0,
				progress,
			},
		];
	});
}

/**
 * Each contract's best count across a merc's server rows: the newest period
 * any server reports, and in it the highest count; done when any server in
 * that period says so. `countsIn` leaves counts out before they are compared.
 */
export function bestServerContracts(
	rows: readonly unknown[],
	countsIn: CountsIn = () => true
): SharedContract[] {
	const best = new Map<string, SharedContract>();
	for (const row of rows) {
		for (const contract of rowContracts(row, countsIn)) {
			const seen = best.get(contract.id);
			if (!seen || contract.period > seen.period) {
				best.set(contract.id, contract);
				continue;
			}
			if (contract.period === seen.period) {
				best.set(contract.id, {
					...seen,
					completed: seen.completed || contract.completed,
					progress: Math.max(seen.progress, contract.progress),
				});
			}
		}
	}
	return [...best.values()];
}

/**
 * The counts a sync's server should raise: for each contract it reports, the
 * best count the merc's other servers report in the same period, when that is
 * higher than this server's.
 */
export function contractShare(
	reported: readonly { id: string; period?: number; progress: number }[],
	otherRows: readonly unknown[]
): { id: string; period: number; progress: number }[] {
	const others = new Map<string, number>();
	for (const contract of bestServerContracts(otherRows)) {
		others.set(`${contract.id}\u0000${contract.period}`, contract.progress);
	}
	const share: { id: string; period: number; progress: number }[] = [];
	for (const contract of reported) {
		const period = contract.period ?? 0;
		const best = others.get(`${contract.id}\u0000${period}`);
		if (best !== undefined && best > contract.progress) {
			share.push({ id: contract.id, period, progress: best });
			if (share.length >= CONTRACT_SHARE_MAX) {
				break;
			}
		}
	}
	return share;
}

/** What of a row the contract counts need: not its stats or inventory. */
const CONTRACT_FIELDS = { contracts: 1, serverId: 1, steamId: 1 } as const;

/**
 * Every server row of one merc, for the site and the sync answer; without
 * those of one server, also what it left under an old id (#222). A row holds
 * the contracts only, or the `fields` a caller asks for instead.
 */
export async function readServerRows(
	db: Db,
	steamId: string,
	exceptServerId?: string,
	fields: Readonly<Record<string, 1>> = CONTRACT_FIELDS
): Promise<StoredServerProgress[]> {
	return db
		.collection<StoredServerProgress>("renown_server_progress")
		.find(
			exceptServerId
				? { serverId: { $nin: idsOfServer(exceptServerId) }, steamId }
				: { steamId },
			{ projection: fields }
		)
		.limit(SERVER_ROWS_MAX)
		.toArray();
}
