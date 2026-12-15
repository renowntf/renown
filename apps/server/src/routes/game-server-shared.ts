import type { RenownAdminConfig, TunableValues } from "@renown/game-data";

import type { StoredServerProgress } from "../domain";
import type { RenownSyncPayload } from "../renown-sync-schema";

// What the game server routes (game-server*.ts) share: their answer headers,
// the clock check every report passes and the sync context. The fallback that
// keeps one news item from costing the merc the rest of a sync is `softly`
// (lib/or-default.ts).

export const NO_STORE = { "Cache-Control": "no-store" } as const;

/** A report is accepted only when its clock is this close to the API's. */
export const CLOCK_SKEW_MS = 300_000;

/** One accepted sync and what every part of keeping it reads. */
export interface SyncContext {
	readonly config: RenownAdminConfig;
	/** When the API took the sync, in epoch milliseconds. */
	readonly now: number;
	/** The stats this server reported before this sync, or null for its first. */
	readonly previousStats: Record<string, unknown> | null;
	/** The season this sync's season XP and season contracts count in. */
	readonly seasonNumber: number;
	readonly sync: RenownSyncPayload;
	/** The merc's progress with this sync in it and all their XP added up
	 * (progress-reads.ts). */
	readonly total: StoredServerProgress | undefined;
	/** Admin's tunables: every payout reads them. */
	readonly values: TunableValues;
}
