import { BAR_DROP_CAPS } from "@renown/game-data";
import type { Db } from "mongodb";

import { BAR_LEDGER, type BarCredit, type StoredLedgerEntry } from "./bar-store";
import { insertOnce } from "./lib/mongo-once";
import { utcDay } from "./recruit-drive-model";

// Gold bars and bar bundles a merc picked up in a match (#270). The game
// server says which pickup it was and what it held; this file decides how
// much of it counts: at most BAR_DROP_CAPS a pickup, a match and a UTC day.
//
// `renown_bar_drops` keeps one document per merc: the bars of the day, of the
// latest matches, and what each of the latest pickups was worth. A pickup
// takes its share there first, in one write that only goes through while
// nothing changed since the read (`rev`), so pickups sent at once cannot pass
// a cap together. Then it is credited under its own key (bar-store.ts). Sent
// again, or after a crash between the two, it finds its share and takes no
// second one.

export const BAR_DROPS = "renown_bar_drops";

/** Matches and pickups a merc's document remembers, newest last. A pickup
 *  older than that is still paid once, by its ledger entry. */
const MATCHES_KEPT = 50;
const PICKUPS_KEPT = 100;
/** Tries when other pickups of the merc get in between. */
const RESERVE_TRIES = 10;

export interface BarDrop {
	bars: number;
	/** Unique on the game server that sends it. */
	id: string;
	kind: "bar-bundle" | "gold-bar";
	/** The match it was picked up in, named by that server. */
	match: string;
}

/** Whether a grant of a report is a bar drop. */
export function isBarDrop(grant: { kind: string }): grant is BarDrop {
	return grant.kind === "gold-bar" || grant.kind === "bar-bundle";
}

export type BarDropCap = "day" | "match";

export interface StoredBarDrops {
	/** The Steam id. */
	_id: string;
	/** UTC day number of `dayBars`. */
	day: number;
	dayBars: number;
	/** Keyed serverId:match. */
	matches: { bars: number; id: string }[];
	pickups: { bars: number; key: string }[];
	/** Goes up with every write. */
	rev: number;
	updatedAt: Date;
}

interface KeyedDrop extends BarDrop {
	key: string;
	matchId: string;
}

type DropCounts = Pick<
	StoredBarDrops,
	"day" | "dayBars" | "matches" | "pickups"
>;

/** The line in the ledger, which the account history shows. */
const DROP_REASONS = {
	"bar-bundle": "Bundle of bars found in a match",
	"gold-bar": "Gold bar found in a match",
} as const;

/** The counts with these pickups in them; one already there stays as it is. */
function countDrops(
	stored: DropCounts | undefined,
	drops: readonly KeyedDrop[],
	today: number
): { capped: BarDropCap | null; counts: DropCounts } {
	// Another API instance may be past midnight already: a day never goes back.
	const day = Math.max(today, stored?.day ?? today);
	let dayBars = stored?.day === day ? stored.dayBars : 0;
	const matches = (stored?.matches ?? []).map((match) => ({ ...match }));
	const pickups = [...(stored?.pickups ?? [])];
	let capped: BarDropCap | null = null;
	for (const drop of drops) {
		if (pickups.some((pickup) => pickup.key === drop.key)) {
			continue;
		}
		let match = matches.find((entry) => entry.id === drop.matchId);
		if (!match) {
			match = { bars: 0, id: drop.matchId };
			matches.push(match);
		}
		const held = Math.min(drop.bars, BAR_DROP_CAPS.pickup);
		const dayLeft = Math.max(0, BAR_DROP_CAPS.day - dayBars);
		const matchLeft = Math.max(0, BAR_DROP_CAPS.match - match.bars);
		const bars = Math.min(held, dayLeft, matchLeft);
		if (bars < held) {
			capped = dayLeft <= matchLeft ? "day" : "match";
		}
		dayBars += bars;
		match.bars += bars;
		pickups.push({ bars, key: drop.key });
	}
	return {
		capped,
		counts: {
			day,
			dayBars,
			matches: matches.slice(-MATCHES_KEPT),
			pickups: pickups.slice(-PICKUPS_KEPT),
		},
	};
}

/** Takes each pickup's share of the caps, once. */
async function reserveDrops(
	db: Db,
	steamId: string,
	drops: readonly KeyedDrop[],
	now: Date
): Promise<{ capped: BarDropCap | null; counts: DropCounts }> {
	const collection = db.collection<StoredBarDrops>(BAR_DROPS);
	for (let attempt = 0; attempt < RESERVE_TRIES; attempt++) {
		const stored = await collection.findOne({ _id: steamId });
		const next = countDrops(
			stored ?? undefined,
			drops,
			utcDay(now.getTime())
		);
		if (!stored) {
			const inserted = await insertOnce(collection, steamId, {
				...next.counts,
				rev: 1,
				updatedAt: now,
			});
			if (inserted) {
				return next;
			}
			continue;
		}
		const written = await collection.updateOne(
			{ _id: steamId, rev: stored.rev },
			{ $inc: { rev: 1 }, $set: { ...next.counts, updatedAt: now } }
		);
		if (written.modifiedCount === 1) {
			return next;
		}
	}
	throw new Error("Could not count a merc's bar drops: too many at once");
}

/**
 * The credits of the bar drops in a grant report, each cut to what the caps
 * leave. `capped` names the cap that cut one now. A pickup worth nothing any
 * more has no credit; the game server is done with it all the same.
 */
export async function barDropCredits(
	db: Db,
	steamId: string,
	serverId: string,
	drops: readonly BarDrop[],
	now: Date
): Promise<{ capped: BarDropCap | null; credits: BarCredit[] }> {
	if (drops.length === 0) {
		return { capped: null, credits: [] };
	}
	const keyed = drops.map((drop) => ({
		...drop,
		key: `${drop.kind}:${serverId}:${drop.id}`,
		matchId: `${serverId}:${drop.match}`,
	}));
	const entries = await db
		.collection<StoredLedgerEntry>(BAR_LEDGER)
		.find({ _id: { $in: keyed.map((drop) => `${steamId}:${drop.key}`) } })
		.toArray();
	const worth = new Map(entries.map((entry) => [entry.key, entry.amount]));
	const open = keyed.filter((drop) => !worth.has(drop.key));
	let capped: BarDropCap | null = null;
	if (open.length > 0) {
		const reserved = await reserveDrops(db, steamId, open, now);
		capped = reserved.capped;
		for (const pickup of reserved.counts.pickups) {
			if (!worth.has(pickup.key)) {
				worth.set(pickup.key, pickup.bars);
			}
		}
	}
	const credits = keyed
		.map((drop) => ({
			bars: worth.get(drop.key) ?? 0,
			key: drop.key,
			reason: DROP_REASONS[drop.kind],
		}))
		.filter((credit) => credit.bars > 0);
	return { capped, credits };
}
