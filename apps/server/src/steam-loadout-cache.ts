import { env } from "@renown/env/server";
import type { Db } from "mongodb";

import { askSteam, STEAM_ID, type SteamLoadout } from "./steam-backpack";
import {
	forgetSteamQueue,
	settleSteamQueue,
	steamCallsRunning,
	steamQueueLength,
	throughSteamBudget,
} from "./steam-loadout-queue";
import {
	type LoadoutRecord,
	type StoredSteamCopy,
	type StoredTfLoadout,
	type SteamReads,
	TF_LOADOUTS,
} from "./tf-loadout-store";

// When the API asks Steam for a merc's backpack. Steam is slow to change and
// quick to refuse, so views answer from the copy kept in Mongo, and Steam is
// asked only when:
// - the merc joins a Renown game server (player config or a sync): one read in
//   the background, at most once in six hours;
// - the merc presses Refresh on their own Loadout: not within a minute of the
//   last call, at most ten a day;
// - the merc signs in on the site and the copy is older than a day: one read
//   in the background, once per sign-in;
// - there is no copy at all, on the first view.
// Every call goes through steam-loadout-queue.ts (budget and back-off). A
// failed call keeps the copy.

export const JOIN_READ_EVERY_MS = 6 * 3_600_000;
export const REFRESH_COOLDOWN_MS = 60_000;
export const REFRESHES_PER_DAY = 10;
export const SIGN_IN_STALE_MS = 24 * 3_600_000;
/** A view that waits for Steam waits this long at most. */
const VIEW_WAIT_MS = 10_000;
/** Above this many remembered joins the old ones are dropped. */
const MEMORY = 5000;

type Reason = "first" | "join" | "refresh" | "sign-in";

/** Steam's answer, or `skipped` when Steam was not called (back-off, a full
 * line, or a view that could not wait), `cooldown` or `limit` for a Refresh
 * the rules turned down. */
export type ReadOutcome =
	| SteamLoadout
	| { kind: "cooldown" }
	| { kind: "limit" }
	| { kind: "skipped" };

/** One call at a time per merc; a burst of requests shares it. */
const pending = new Map<string, Promise<ReadOutcome>>();
/** Background reads, for tests to wait on. */
const background = new Set<Promise<unknown>>();
/** Per merc, when a join may next look for a read. */
const joinChecked = new Map<string, number>();

/** Whether this API can ask Steam at all. */
export function steamReadsOn(): boolean {
	return Boolean(env.STEAM_API_KEY);
}

/** A Steam answer as the copy to keep; null when it is not one. */
export function steamCopyOf(read: ReadOutcome): StoredSteamCopy | null {
	if (read.kind === "public") {
		return {
			classes: read.loadout.classes,
			private: false,
			readAt: new Date(read.loadout.fetchedAt),
			taunts: read.taunts,
		};
	}
	if (read.kind === "private") {
		return { classes: {}, private: true, readAt: new Date(read.at) };
	}
	return null;
}

function day(at: number): string {
	return new Date(at).toISOString().slice(0, 10);
}

/** What a call writes next to the copy, by why it was made. */
function marks(
	reason: Reason,
	reads: SteamReads,
	at: Date,
	signIn?: string
): Record<string, unknown> {
	const set: Record<string, unknown> = { "steamReads.askedAt": at };
	if (reason === "join") {
		set["steamReads.joinAt"] = at;
	}
	if (reason === "sign-in" && signIn) {
		set["steamReads.signIn"] = signIn;
	}
	if (reason === "refresh") {
		const today = day(at.getTime());
		set["steamReads.refreshDay"] = today;
		set["steamReads.refreshCount"] =
			(reads.refreshDay === today ? (reads.refreshCount ?? 0) : 0) + 1;
	}
	return set;
}

function track(work: Promise<unknown>) {
	const kept = work
		.catch(() => undefined)
		.finally(() => background.delete(kept));
	background.add(kept);
}

/** One Steam call within the budget; the answer is kept when it is good. */
function readSteam(
	db: Db,
	steamId: string,
	reason: Reason,
	reads: SteamReads,
	signIn?: string
): Promise<ReadOutcome> {
	const key = env.STEAM_API_KEY;
	if (!key) {
		return Promise.resolve({ kind: "off" });
	}
	const shared = pending.get(steamId);
	if (shared) {
		return shared;
	}
	let outcome: ReadOutcome = { kind: "skipped" };
	const read = throughSteamBudget(async () => {
		const now = Date.now();
		const answer = await askSteam(key, steamId, now);
		outcome = answer;
		const copy = steamCopyOf(answer);
		// Losing the write costs a later call, never the answer.
		await db
			.collection<StoredTfLoadout>(TF_LOADOUTS)
			.updateOne(
				{ _id: steamId },
				{
					$set: {
						...marks(reason, reads, new Date(now), signIn),
						...(copy ? { steam: copy } : {}),
					},
				},
				{ upsert: true }
			)
			.catch(() => undefined);
		return answer.kind !== "unavailable";
	})
		.then(() => outcome)
		.finally(() => pending.delete(steamId));
	pending.set(steamId, read);
	return read;
}

/** A read a view waits for, but not for long: Steam may be slow. */
function waitForView(read: Promise<ReadOutcome>): Promise<ReadOutcome> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<ReadOutcome>((resolve) => {
		timer = setTimeout(() => resolve({ kind: "skipped" }), VIEW_WAIT_MS);
		timer.unref?.();
	});
	return Promise.race([read, late]).finally(() => clearTimeout(timer));
}

function rememberJoin(steamId: string, next: number) {
	if (joinChecked.size >= MEMORY) {
		joinChecked.clear();
	}
	joinChecked.set(steamId, next);
}

/**
 * A merc joined a Renown game server, or synced from one: their backpack is
 * read in the background, unless it was read for a join in the last six
 * hours. Returns at once.
 */
export function noteMercJoined(db: Db, steamId: string, now: number): void {
	if (!(steamReadsOn() && STEAM_ID.test(steamId))) {
		return;
	}
	const next = joinChecked.get(steamId);
	// A clock that was set back must not hold the next read for long.
	if (next !== undefined && now < next && next - now <= JOIN_READ_EVERY_MS) {
		return;
	}
	rememberJoin(steamId, now + JOIN_READ_EVERY_MS);
	track(
		(async () => {
			const stored = await db
				.collection<StoredTfLoadout>(TF_LOADOUTS)
				.findOne({ _id: steamId }, { projection: { steamReads: 1 } });
			const reads = stored?.steamReads ?? {};
			const joined = reads.joinAt instanceof Date ? reads.joinAt.getTime() : 0;
			if (now >= joined && now - joined < JOIN_READ_EVERY_MS) {
				rememberJoin(steamId, joined + JOIN_READ_EVERY_MS);
				return;
			}
			const outcome = await readSteam(db, steamId, "join", reads);
			// Steam was not called: a later sync may try again.
			if (outcome.kind === "skipped") {
				joinChecked.delete(steamId);
			}
		})()
	);
}

/** Refresh on the merc's own Loadout: a call unless the rules say no. */
async function refresh(
	db: Db,
	steamId: string,
	reads: SteamReads,
	now: number
): Promise<ReadOutcome> {
	const asked = reads.askedAt instanceof Date ? reads.askedAt.getTime() : null;
	if (asked !== null && now >= asked && now - asked < REFRESH_COOLDOWN_MS) {
		return { kind: "cooldown" };
	}
	if (
		reads.refreshDay === day(now) &&
		(reads.refreshCount ?? 0) >= REFRESHES_PER_DAY
	) {
		return { kind: "limit" };
	}
	return await waitForView(readSteam(db, steamId, "refresh", reads));
}

/**
 * The Steam copy a view shows. A view itself never calls Steam, except the
 * first one (no copy yet) and the merc's own Refresh. The merc's first view
 * after a sign-in reads a copy older than a day again in the background.
 */
export async function steamCopyForView(
	db: Db,
	steamId: string,
	record: LoadoutRecord,
	view: { now: number; refresh?: boolean; signIn?: string }
): Promise<{ copy: StoredSteamCopy | null; read: ReadOutcome | null }> {
	if (!(steamReadsOn() && STEAM_ID.test(steamId))) {
		return { copy: record.steam, read: null };
	}
	let read: ReadOutcome | null = null;
	if (view.refresh) {
		read = await refresh(db, steamId, record.reads, view.now);
	} else if (!record.steam) {
		read = await waitForView(readSteam(db, steamId, "first", record.reads));
	} else if (
		view.signIn &&
		view.signIn !== record.reads.signIn &&
		view.now - record.steam.readAt.getTime() >= SIGN_IN_STALE_MS
	) {
		track(readSteam(db, steamId, "sign-in", record.reads, view.signIn));
	}
	return { copy: (read && steamCopyOf(read)) ?? record.steam, read };
}

/** Waits until no read is running; reads waiting in line for the budget
 * stay there. For tests. */
export async function settleSteamReads(): Promise<void> {
	for (let turn = 0; turn < 1000; turn++) {
		await settleSteamQueue();
		await new Promise((resolve) => setTimeout(resolve, 0));
		if (steamCallsRunning() === 0 && background.size <= steamQueueLength()) {
			return;
		}
	}
}

/** Forgets what this process remembers, as a restart does. For tests. */
export function forgetSteamLoadouts(): void {
	pending.clear();
	background.clear();
	joinChecked.clear();
	forgetSteamQueue();
}
