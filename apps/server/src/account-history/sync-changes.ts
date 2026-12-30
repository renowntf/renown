import {
	currentServerId,
	formerServerIds,
	rotationMapLabel,
	SPELLS,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { type StoredXpGrant, XP_GRANTS } from "../birthday-records";
import type { StoredServerProgress } from "../domain";
import { insertOnce } from "../lib/mongo-once";
import { isRecord, whole } from "../lib/stored-values";
import type { SyncPayouts } from "../payout-delivery";
import { PAYOUT_DELIVERIES } from "../payout-delivery-model";
import { addCounts } from "../progress-reads";
import type { RenownSyncPayload } from "../renown-sync-schema";
import {
	ACCOUNT_LEDGER,
	ACCOUNT_MARKS,
	type AccountLine,
	playLineExpiry,
} from "./ledger";

// XP and tokens of a sync, as history lines (#210).
//
// A game server reports how much a merc has there, not what changed. The mark
// `<server>:<merc>` in ACCOUNT_MARKS holds the last report counted, and a
// newer report's difference to it is what changed. The lines are kept on the
// mark in the same write that moves it, and written to the ledger after:
// a report counts once, and one cut short is finished by the next.
//
// A server's XP also grows by what the API told it to pay: grants from the
// site, contracts, coins, ranks and badges. Those have records of their own
// (sources.ts), so they are taken off here and only XP from play is left.
// A plugin from before payout ids (payout-delivery.ts) does not say what it
// paid: its payouts stay in the play XP.
//
// The first report after this shipped counts from the report before it, so
// XP from earlier play is never listed.

const STEAM_ID = /^\d{17}$/;
/** Play XP goes on one line until the merc is away this long. */
const SESSION_GAP_MS = 30 * 60_000;
/** Payout ids a mark remembers: more than one sync names. */
const SETTLED_KEEP = 32;
/** Tries when another sync of the same merc moves the mark first. */
const TRIES = 4;

type Sync = Pick<
	RenownSyncPayload,
	"inventory" | "map" | "sequence" | "serverId" | "steamId" | "xp"
>;

/** A server's progress row as it was before a sync. */
export type EarlierReport = Pick<
	StoredServerProgress,
	"inventory" | "receivedAt" | "syncedAt" | "xp"
> & { sequence?: unknown };

type Counts = Record<string, number>;

interface PlaySession {
	at: Date;
	/** The id of its XP line. */
	lineId: string;
	map: string;
}

interface StoredMark {
	/** serverId:steamId */
	_id: string;
	/** When the last report counted was taken. */
	at: Date;
	careerXp: number;
	/** Tokens held, by "token:<key>" and "spell:<key>". */
	counts: Counts;
	/** XP the API paid that no report held yet: taken off the next. */
	owed: number;
	/** Lines not known to be in the ledger yet. */
	pending: AccountLine[];
	sequence: number;
	session: PlaySession | null;
	/** Payout ids taken off already. */
	settled: string[];
}

/** An inventory's tokens and spells as one list of counts. */
function countsOf(inventory: unknown): Counts {
	const held: Record<string, unknown> = isRecord(inventory) ? inventory : {};
	const all: Counts = {};
	for (const [prefix, stacks] of [
		["token", held.tokens],
		["spell", held.spellTokens],
	] as const) {
		const counts: Counts = {};
		addCounts(counts, stacks);
		for (const [key, count] of Object.entries(counts)) {
			all[`${prefix}:${key}`] = count;
		}
	}
	return all;
}

/** "token:class:commando:heavy" is a Heavy Token, "spell:fireball" a
 *  Fireball Spell. */
export function tokenLineName(key: string): string {
	const word = key.split(":").at(-1) ?? key;
	if (key.startsWith("spell:")) {
		const spell = SPELLS.find(({ id }) => id === word);
		return `${spell?.label ?? capital(word.replaceAll("_", " "))} Spell`;
	}
	return `${capital(word)} Token`;
}

function capital(word: string): string {
	return word.charAt(0).toUpperCase() + word.slice(1);
}

/** What was counted before the first mark: the server's report before this
 *  sync, also one under the server's old id (#222), or nothing. */
async function firstMark(
	db: Db,
	sync: Sync,
	earlier: EarlierReport | null,
	now: Date
): Promise<Omit<StoredMark, "_id">> {
	const former = formerServerIds(sync.serverId);
	const report =
		earlier ??
		(former.length > 0
			? await db
					.collection<StoredServerProgress>("renown_server_progress")
					.findOne({ serverId: { $in: former }, steamId: sync.steamId })
			: null);
	return {
		at: report?.receivedAt ?? report?.syncedAt ?? now,
		careerXp: whole(report?.xp?.career),
		counts: countsOf(report?.inventory),
		owed: 0,
		pending: [],
		sequence: whole(earlier?.sequence),
		session: null,
		settled: [],
	};
}

/** XP grants from the site this server took since the mark: they came with
 *  the answer to a report, so they are in the one after it. One still out
 *  with an id is in none: it counts when the plugin says that it paid it
 *  (xp-grant-delivery.ts). */
async function grantedXp(
	db: Db,
	sync: Sync,
	since: Date,
	now: Date
): Promise<number> {
	const taken = await db
		.collection<StoredXpGrant>(XP_GRANTS)
		.find({
			paidAt: { $gte: since, $lt: now },
			paidBy: sync.serverId,
			steamId: sync.steamId,
		})
		.toArray();
	return taken.reduce(
		(sum, grant) => sum + (grant.deliveryId ? 0 : whole(grant.xp)),
		0
	);
}

function payoutXp({ recruitDrive, ...lists }: SyncPayouts): number {
	let xp = whole(recruitDrive?.xp);
	for (const list of Object.values(lists)) {
		for (const payout of list) {
			xp += "xp" in payout ? whole(payout.xp) : 0;
		}
	}
	return xp;
}

/** The XP of the payouts a plugin says it paid, each counted once. */
async function settledXp(
	db: Db,
	mark: StoredMark,
	steamId: string,
	paid: readonly string[]
): Promise<{ ids: string[]; xp: number }> {
	const fresh = paid.filter((id) => !mark.settled.includes(id));
	if (fresh.length === 0) {
		return { ids: [], xp: 0 };
	}
	const deliveries = await db
		.collection<{ _id: string; answer: SyncPayouts | null; steamId: string }>(
			PAYOUT_DELIVERIES
		)
		.find({ _id: { $in: fresh }, steamId })
		.toArray();
	return {
		ids: deliveries.map((delivery) => delivery._id),
		xp: deliveries.reduce(
			(sum, { answer }) => sum + (answer ? payoutXp(answer) : 0),
			0
		),
	};
}

/** The line of each token count that is not what it was. */
function tokenLines(
	sync: Sync,
	before: Counts,
	after: Counts,
	now: Date
): AccountLine[] {
	const place = rotationMapLabel(sync.map);
	const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
	return [...keys].sort().flatMap((key) => {
		const amount = (after[key] ?? 0) - (before[key] ?? 0);
		return amount === 0
			? []
			: [
					{
						_id: `${sync.steamId}:token:${sync.serverId}:${sync.sequence}:${key}`,
						amount,
						at: now,
						expiresAt: playLineExpiry(now),
						kind: "tokens" as const,
						name: tokenLineName(key),
						reason: `${amount > 0 ? "Found" : "Used"} on ${place}`,
						source: currentServerId(sync.serverId),
						steamId: sync.steamId,
					},
				];
	});
}

/** The mark after a sync, or null when the sync changed nothing. */
async function countSync(
	db: Db,
	mark: StoredMark,
	sync: Sync,
	paid: readonly string[],
	now: Date
): Promise<Omit<StoredMark, "_id"> | null> {
	// A plugin older than the field sends no inventory.
	const counts = sync.inventory ? countsOf(sync.inventory) : mark.counts;
	const pending = tokenLines(sync, mark.counts, counts, now);
	const settled = await settledXp(db, mark, sync.steamId, paid);
	const careerXp = whole(sync.xp.career);
	const grown = careerXp - mark.careerXp;
	if (grown === 0 && settled.ids.length === 0 && pending.length === 0) {
		return null;
	}
	const known = await grantedXp(db, sync, mark.at, now);
	const rest = grown - known - settled.xp - mark.owed;
	let { session } = mark;
	if (grown < 0 || rest > 0) {
		const same =
			grown > 0 &&
			session?.map === sync.map &&
			now.getTime() - session.at.getTime() < SESSION_GAP_MS;
		const lineId =
			same && session
				? session.lineId
				: `${sync.steamId}:xp:${sync.serverId}:${sync.sequence}`;
		session = grown > 0 ? { at: now, lineId, map: sync.map } : null;
		pending.push({
			_id: lineId,
			amount: grown > 0 ? rest : grown,
			at: now,
			expiresAt: playLineExpiry(now),
			kind: "xp",
			lastSequence: sync.sequence,
			name: "XP",
			reason:
				grown > 0
					? `Played on ${rotationMapLabel(sync.map)}`
					: "The game server's count went back",
			source: currentServerId(sync.serverId),
			steamId: sync.steamId,
		});
	}
	return {
		at: now,
		careerXp,
		counts,
		// Paid but not in this report: the next one that grows holds it.
		owed: grown < 0 ? 0 : Math.max(0, -rest),
		pending,
		sequence: sync.sequence,
		session,
		settled: [...mark.settled, ...settled.ids].slice(-SETTLED_KEEP),
	};
}

/** Puts a mark's lines in the ledger. Safe to run again. */
async function writeLines(
	db: Db,
	lines: readonly AccountLine[]
): Promise<void> {
	const ledger = db.collection<AccountLine>(ACCOUNT_LEDGER);
	for (const { _id, ...line } of lines) {
		if (line.lastSequence !== undefined) {
			// The session's line grows, once per sync.
			const { amount, at, expiresAt, lastSequence } = line;
			const grown = await ledger.updateOne(
				{ _id, lastSequence: { $lt: lastSequence } },
				{ $inc: { amount }, $set: { at, expiresAt, lastSequence } }
			);
			if (grown.matchedCount === 1) {
				continue;
			}
		}
		await insertOnce(ledger, _id, line);
	}
}

/**
 * Writes the XP and token lines of a sync that was kept. `earlier` is the
 * server's report before it, `paid` the payout ids the plugin says it paid.
 * Call it before those payouts are settled (openPayouts), which forgets them.
 */
export async function recordSyncChanges(
	db: Db,
	sync: Sync,
	earlier: EarlierReport | null,
	paid: readonly string[],
	now: Date
): Promise<void> {
	if (!STEAM_ID.test(sync.steamId)) {
		return;
	}
	const marks = db.collection<StoredMark>(ACCOUNT_MARKS);
	const _id = `${sync.serverId}:${sync.steamId}`;
	for (let left = TRIES; left > 0; left--) {
		const mark = await marks.findOne({ _id });
		if (!mark) {
			await insertOnce(marks, _id, await firstMark(db, sync, earlier, now));
			continue;
		}
		if (mark.pending.length > 0) {
			await writeLines(db, mark.pending);
		}
		if (sync.sequence <= mark.sequence) {
			return;
		}
		const next = await countSync(db, mark, sync, paid, now);
		if (!next) {
			return;
		}
		const moved = await marks.updateOne(
			{ _id, sequence: mark.sequence },
			{ $set: next }
		);
		if (moved.matchedCount === 1) {
			await writeLines(db, next.pending);
			await marks.updateOne(
				{ _id, sequence: next.sequence },
				{ $set: { pending: [] } }
			);
			return;
		}
	}
}
