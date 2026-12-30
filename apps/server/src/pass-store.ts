import type { StaffAction } from "@renown/game-data";
import type { Db } from "mongodb";

import type { StaffMember } from "./admin-access";
import { claimOnce } from "./lib/mongo-once";

// The Renown Pass a merc holds, one record per Steam ID. Nothing sells it
// yet (game-data shop.ts, SHOP_ITEMS_ON_SALE): only an admin gives and ends
// one, on /admin/players. Every change stands in the record's own log, in
// the same write as the change, so a Pass never changes without its line.
// What a Pass gives is asked here on every request: private servers
// (private-server-store.ts).

export const PASSES = "renown_pass";
/** The most lines one record keeps, the newest first. */
const LOG_MAX = 50;
const DAY_MS = 86_400_000;

type PassLogLine = {
	action: "end" | "give";
	at: Date;
	by: { id: string; name: string };
	id: string;
	reason: string;
	/** When the Pass ends after this change. */
	until: Date;
};

type StoredPass = {
	/** SteamID64. */
	_id: string;
	endsAt: Date;
	log: PassLogLine[];
	/** The merc's name when staff last changed it, for the staff log. */
	name: string;
	/** Who gives it. A paid order gets its own source once one exists. */
	source: "staff";
	startedAt: Date;
	updatedAt: Date;
};

const passes = (db: Db) => db.collection<StoredPass>(PASSES);

const inForce = (pass: StoredPass | null | undefined, now: Date): boolean =>
	pass?.endsAt instanceof Date && pass.endsAt.getTime() > now.getTime();

/** When the merc's Renown Pass ends, or null without one in force. */
export async function passUntil(
	db: Db,
	steamId: string,
	now: Date
): Promise<Date | null> {
	const pass = await passes(db).findOne({ _id: steamId });
	return pass && inForce(pass, now) ? pass.endsAt : null;
}

export type PassChange =
	| { ok: true; until: Date }
	/** "held": one is in force already. "none": there is none to end.
	 * "changed": somebody else changed it at the same moment. */
	| { ok: false; reason: "changed" | "held" | "none" };

/** Writes `next` over the record as it was read, or says it changed. */
async function writePass(
	db: Db,
	before: StoredPass | null | undefined,
	next: StoredPass
): Promise<PassChange> {
	const { _id, ...fields } = next;
	const written = before
		? (
				await passes(db).updateOne(
					{ _id, updatedAt: before.updatedAt },
					{ $set: fields }
				)
			).matchedCount > 0
		: await claimOnce(passes(db), next);
	return written
		? { ok: true, until: next.endsAt }
		: { ok: false, reason: "changed" };
}

/** Who gets a Pass, and what the log says of it. */
export type PassTarget = { name: string; reason: string; steamId: string };

/** Gives a merc without a Pass one for `days` days. */
export async function givePass(
	db: Db,
	by: StaffMember,
	target: PassTarget,
	days: number,
	now: Date
): Promise<PassChange> {
	const before = await passes(db).findOne({ _id: target.steamId });
	if (inForce(before, now)) {
		return { ok: false, reason: "held" };
	}
	const until = new Date(now.getTime() + days * DAY_MS);
	return writePass(db, before, {
		_id: target.steamId,
		endsAt: until,
		log: [
			lineOf("give", by, target.reason, until, now),
			...(before?.log ?? []),
		].slice(0, LOG_MAX),
		name: target.name,
		source: "staff",
		startedAt: now,
		updatedAt: now,
	});
}

/** Ends the merc's Pass now. */
export async function endPass(
	db: Db,
	by: StaffMember,
	target: PassTarget,
	now: Date
): Promise<PassChange> {
	const before = await passes(db).findOne({ _id: target.steamId });
	if (!(before && inForce(before, now))) {
		return { ok: false, reason: "none" };
	}
	return writePass(db, before, {
		...before,
		endsAt: now,
		log: [
			lineOf("end", by, target.reason, now, now),
			...(before.log ?? []),
		].slice(0, LOG_MAX),
		name: target.name || before.name,
		updatedAt: now,
	});
}

function lineOf(
	action: PassLogLine["action"],
	by: StaffMember,
	reason: string,
	until: Date,
	at: Date
): PassLogLine {
	return {
		action,
		at,
		by: { id: by.id, name: by.name },
		id: crypto.randomUUID(),
		reason,
		until,
	};
}

/** The newest Passes staff gave and ended, for the Overview and the log. */
export async function readPassMarks(
	db: Db,
	limit: number
): Promise<StaffAction[]> {
	// The newest `limit` lines are all in the records changed last.
	const changed = await passes(db)
		.find({})
		.sort({ updatedAt: -1 })
		.limit(limit)
		.toArray();
	return changed
		.flatMap((pass) =>
			(pass.log ?? []).map((line) => ({
				at: line.at.toISOString(),
				by: line.by.name,
				id: line.id,
				label:
					line.action === "give" ? "Gave a Renown Pass" : "Ended a Renown Pass",
				reason: line.reason,
				target: pass.name || pass._id,
			}))
		)
		.sort((a, b) => b.at.localeCompare(a.at))
		.slice(0, limit);
}
