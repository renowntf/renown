import { Clock, Effect } from "effect";
import { z } from "zod";

import { Database } from "./services/database";

// Enlistment: the list of accounts that signed up before the servers open
// (RENOWN_PLAY=closed). One document per account. It holds the order people
// enlisted in, where they want to play, and an email address only when the
// player asked to be told about the opening.

/** Where a recruit wants a server. It decides which regions open first. */
export const ENLIST_REGIONS = ["na", "sa", "eu", "mea", "asia", "oce"] as const;
export type EnlistRegion = (typeof ENLIST_REGIONS)[number];

/**
 * What a player may set on their enlistment. A field that is left out stays
 * as it is; `null` clears it.
 */
export const enlistRequestSchema = z
	.object({
		email: z.union([z.email().max(254), z.null()]).optional(),
		region: z.union([z.enum(ENLIST_REGIONS), z.null()]).optional(),
	})
	.strict();
export type EnlistRequest = z.output<typeof enlistRequestSchema>;

export type StoredEnlistment = {
	/** The account ID. */
	_id: string;
	/** Set only when the player asked for a notice. Never public. */
	email: string | null;
	enlistedAt: Date;
	name: string;
	/** The order of enlisting, from 1. A number is never given twice. */
	number: number;
	region: EnlistRegion | null;
	/** Null for an account made with an email address only. */
	steamId: string | null;
	updatedAt: Date;
};

type StoredCounter = { _id: string; value: number };

/** A player's own enlistment, as the website shows it to them. */
export type Enlistment = {
	email: string | null;
	enlistedAt: string;
	number: number;
	region: EnlistRegion | null;
	/** False for an email-only account, which cannot join a game server. */
	steam: boolean;
};

const ENLISTMENTS = "renown_enlistments";
const COUNTERS = "renown_counters";
const COUNTER_ID = "enlistments";
/** The most enlistments the admin summary reads. */
const SUMMARY_LIMIT = 20_000;
const SUMMARY_DAYS = 14;
const SUMMARY_LATEST = 20;
const DAY_MS = 86_400_000;

export function publicEnlistment(stored: StoredEnlistment): Enlistment {
	return {
		email: stored.email,
		enlistedAt: stored.enlistedAt.toISOString(),
		number: stored.number,
		region: stored.region,
		steam: stored.steamId !== null,
	};
}

function isDuplicateKey(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { code?: unknown }).code === 11_000
	);
}

/**
 * How many accounts have enlisted. It counts the list and does not read the
 * number counter, which runs ahead when two requests of one account race.
 */
export const readRecruitCount = Effect.gen(function* () {
	const database = yield* Database;
	return yield* database.run((db) =>
		db.collection<StoredEnlistment>(ENLISTMENTS).estimatedDocumentCount()
	);
});

/** An account's enlistment, or null when it has none. */
export const findEnlistment = Effect.fn("findEnlistment")(function* (
	userId: string
) {
	const database = yield* Database;
	const stored = yield* database.run((db) =>
		db.collection<StoredEnlistment>(ENLISTMENTS).findOne({ _id: userId })
	);
	return stored ?? null;
});

/**
 * Puts an account on the list, or changes what it asked for. Enlisting twice
 * keeps the first number and date.
 */
export const enlist = Effect.fn("enlist")(function* (
	recruit: { name: string; steamId: string | null; userId: string },
	changes: EnlistRequest
) {
	const database = yield* Database;
	const now = new Date(yield* Clock.currentTimeMillis);
	const email =
		typeof changes.email === "string"
			? changes.email.trim().toLowerCase()
			: changes.email;
	return yield* database.run(async (db): Promise<StoredEnlistment> => {
		const enlistments = db.collection<StoredEnlistment>(ENLISTMENTS);
		let current = await enlistments.findOne({ _id: recruit.userId });
		if (!current) {
			const counter = await db
				.collection<StoredCounter>(COUNTERS)
				.findOneAndUpdate(
					{ _id: COUNTER_ID },
					{ $inc: { value: 1 } },
					{ returnDocument: "after", upsert: true }
				);
			const fresh: StoredEnlistment = {
				_id: recruit.userId,
				email: email ?? null,
				enlistedAt: now,
				name: recruit.name,
				number: counter?.value ?? 1,
				region: changes.region ?? null,
				steamId: recruit.steamId,
				updatedAt: now,
			};
			try {
				await enlistments.insertOne(fresh);
				return fresh;
			} catch (error) {
				// Two requests of one account at once: the other one enlisted it.
				// The number taken here stays unused.
				if (!isDuplicateKey(error)) {
					throw error;
				}
				current = await enlistments.findOne({ _id: recruit.userId });
				if (!current) {
					throw error;
				}
			}
		}
		// Only the fields this request changes are written, so two requests of
		// one account at once cannot put back a value the other one replaced.
		const set: Partial<StoredEnlistment> = {
			name: recruit.name,
			updatedAt: now,
		};
		if (email !== undefined) {
			set.email = email;
		}
		if (changes.region !== undefined) {
			set.region = changes.region;
		}
		// A Steam account that signs in later keeps its place on the list.
		if (recruit.steamId !== null) {
			set.steamId = recruit.steamId;
		}
		const updated = await enlistments.findOneAndUpdate(
			{ _id: current._id },
			{ $set: set },
			{ returnDocument: "after" }
		);
		return updated ?? { ...current, ...set };
	});
});

export type EnlistmentSummary = {
	/** By the day of enlisting (UTC), oldest first. */
	byDay: { count: number; day: string }[];
	byRegion: Record<EnlistRegion | "unset", number>;
	latest: {
		enlistedAt: string;
		name: string;
		number: number;
		region: EnlistRegion | null;
		steamId: string | null;
	}[];
	total: number;
	withEmail: number;
	withSteam: number;
};

function isRegion(value: unknown): value is EnlistRegion {
	return (ENLIST_REGIONS as readonly unknown[]).includes(value);
}

/** The newest enlistments first, for the admin pages. */
const readEnlistments = Effect.gen(function* () {
	const database = yield* Database;
	return yield* database.run((db) =>
		db
			.collection<StoredEnlistment>(ENLISTMENTS)
			.find({})
			.sort({ number: -1 })
			.limit(SUMMARY_LIMIT)
			.toArray()
	);
});

/** Who enlisted, counted for the admin page. */
export const readEnlistmentSummary = Effect.gen(function* () {
	const rows = yield* readEnlistments;
	const today = Math.floor((yield* Clock.currentTimeMillis) / DAY_MS);
	const days = new Map<string, number>();
	for (let back = SUMMARY_DAYS - 1; back >= 0; back -= 1) {
		days.set(new Date((today - back) * DAY_MS).toISOString().slice(0, 10), 0);
	}
	const byRegion: EnlistmentSummary["byRegion"] = {
		asia: 0,
		eu: 0,
		mea: 0,
		na: 0,
		oce: 0,
		sa: 0,
		unset: 0,
	};
	let withEmail = 0;
	let withSteam = 0;
	for (const row of rows) {
		byRegion[isRegion(row.region) ? row.region : "unset"] += 1;
		withEmail += row.email ? 1 : 0;
		withSteam += row.steamId ? 1 : 0;
		const day = row.enlistedAt.toISOString().slice(0, 10);
		const count = days.get(day);
		if (count !== undefined) {
			days.set(day, count + 1);
		}
	}
	const summary: EnlistmentSummary = {
		byDay: [...days].map(([day, count]) => ({ count, day })),
		byRegion,
		latest: rows.slice(0, SUMMARY_LATEST).map((row) => ({
			enlistedAt: row.enlistedAt.toISOString(),
			name: row.name,
			number: row.number,
			region: isRegion(row.region) ? row.region : null,
			steamId: row.steamId,
		})),
		total: rows.length,
		withEmail,
		withSteam,
	};
	return summary;
});

/**
 * One CSV cell. A value that a spreadsheet would run as a formula gets a
 * leading apostrophe: names come from Steam and can be anything.
 */
function csvCell(value: string): string {
	const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
	return `"${safe.replaceAll('"', '""')}"`;
}

/**
 * The recruits who asked to be told about the opening, as a CSV file: the
 * list a launch notice goes to. Nobody else's address is in it.
 */
export const readEnlistmentNoticeCsv = Effect.gen(function* () {
	const rows = yield* readEnlistments;
	const lines = ["number,name,email,region,steam_id,enlisted_at"];
	for (const row of [...rows].reverse()) {
		if (!row.email) {
			continue;
		}
		lines.push(
			[
				String(row.number),
				row.name,
				row.email,
				row.region ?? "",
				row.steamId ?? "",
				row.enlistedAt.toISOString(),
			]
				.map(csvCell)
				.join(",")
		);
	}
	return `${lines.join("\r\n")}\r\n`;
});
