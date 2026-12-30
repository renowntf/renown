import {
	CREATORS_HREF,
	type CreatorItem,
	creatorHref,
	type ReviewShow,
	type StaffSubmission,
	type StaffSubmissionsAnswer,
	SUBMISSION_WAIT_DAYS,
	SUBMISSIONS_WAITING_MAX,
	type Submission,
	type SubmissionInput,
	type SubmissionsAnswer,
	WORKSHOP_MAPS,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import type { StaffMember } from "../admin-access";
import type { Applicant } from "../applications/application-store";
import { behindCursor, type ListCursor, listPageOf } from "../lib/list-cursor";
import { insertOnce } from "../lib/mongo-once";
import { softly } from "../lib/or-default";
import { notifyDb } from "../notification-store";
import { Database } from "../services/database";
import { readWorkshopItem } from "./workshop-item";

// Workshop items creators send to Renown (game-data workshop-submissions.ts).
//
//   renown_workshop_submissions   one per try, `_id` "<workshop id>-<n>": an
//                                 item's first is n 1. The next one starts
//                                 only some days after the last was declined,
//                                 so two sent at once are the same id and
//                                 MongoDB keeps one.
//
// Only the Steam account that published an item can send it. An answer only
// lands on a submission that still waits, so a second one changes nothing.
// An accepted item stands on its creator's page; it goes on no server.

const SUBMISSIONS = "renown_workshop_submissions";
const DAY_MS = 86_400_000;
/** The most of a merc's own submissions their page lists. */
const OWN_MAX = 100;
/** The most accepted items the public pages read. */
const ACCEPTED_MAX = 2000;

interface StoredSubmission {
	_id: string;
	answeredAt: Date | null;
	answeredBy: { id: string; name: string } | null;
	/** The merc's picture on Steam. */
	face: string | null;
	/** The item's picture on Steam. */
	image: string | null;
	missions: string | null;
	n: number;
	name: string;
	reason: string;
	sentAt: Date;
	status: Submission["status"];
	steamId: string;
	title: string;
	userId: string;
	workshopId: string;
}

const submissions = (db: Db) => db.collection<StoredSubmission>(SUBMISSIONS);

export const ensureSubmissionIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			await submissions(db).createIndex({ steamId: 1, sentAt: -1 });
			await submissions(db).createIndex({ workshopId: 1, n: -1 });
			await submissions(db).createIndex({ status: 1, sentAt: 1 });
			await submissions(db).createIndex({ status: 1, answeredAt: -1 });
		})
		.pipe(
			softly("Renown could not create the submission indexes", () => undefined)
		);
});

const itemOf = (stored: StoredSubmission): CreatorItem => ({
	image: stored.image,
	title: stored.title,
	workshopId: stored.workshopId,
});

function viewOf(stored: StoredSubmission): Submission {
	return {
		...itemOf(stored),
		answeredAt: stored.answeredAt?.toISOString() ?? null,
		id: stored._id,
		missions: stored.missions,
		reason: stored.reason,
		sentAt: stored.sentAt.toISOString(),
		status: stored.status,
	};
}

export async function readOwnSubmissions(
	db: Db,
	steamId: string
): Promise<SubmissionsAnswer> {
	const own = await submissions(db)
		.find({ steamId })
		.sort({ sentAt: -1 })
		.limit(OWN_MAX)
		.toArray();
	return { steamId, submissions: own.map(viewOf) };
}

export type SubmitRefusal =
	| "accepted"
	| "catalog"
	| "down"
	| "item"
	| "many"
	| "owner"
	| "pending"
	| "waiting";

/** Sends an item, when Steam says the merc published it. */
export async function sendSubmission(
	db: Db,
	merc: Applicant,
	input: SubmissionInput,
	now: Date
): Promise<
	{ answer: SubmissionsAnswer; ok: true } | { ok: false; reason: SubmitRefusal }
> {
	const no = (reason: SubmitRefusal) => ({ ok: false as const, reason });
	const { workshopId } = input;
	if (WORKSHOP_MAPS.some((map) => map.workshopId === workshopId)) {
		return no("catalog");
	}
	const [[last], open] = await Promise.all([
		submissions(db).find({ workshopId }).sort({ n: -1 }).limit(1).toArray(),
		submissions(db).countDocuments({ status: "open", steamId: merc.steamId }),
	]);
	if (last && last.status !== "declined") {
		return no(last.status === "accepted" ? "accepted" : "pending");
	}
	const declinedAt = last?.answeredAt?.getTime();
	if (
		declinedAt &&
		now.getTime() < declinedAt + SUBMISSION_WAIT_DAYS * DAY_MS
	) {
		return no("waiting");
	}
	if (open >= SUBMISSIONS_WAITING_MAX) {
		return no("many");
	}
	const item = await readWorkshopItem(workshopId);
	if (item === "down") {
		return no("down");
	}
	if (!item) {
		return no("item");
	}
	if (item.owner !== merc.steamId) {
		return no("owner");
	}
	const n = (last?.n ?? 0) + 1;
	const written = await insertOnce(submissions(db), `${workshopId}-${n}`, {
		answeredAt: null,
		answeredBy: null,
		face: merc.image,
		image: item.image,
		missions: input.missions,
		n,
		name: merc.name,
		reason: "",
		sentAt: now,
		status: "open",
		steamId: merc.steamId,
		title: item.title,
		userId: merc.userId,
		workshopId,
	});
	return written
		? { answer: await readOwnSubmissions(db, merc.steamId), ok: true }
		: no("pending");
}

/** How many submissions wait for an answer. */
export async function countWaitingSubmissions(db: Db): Promise<number> {
	return await submissions(db).countDocuments({ status: "open" });
}

function staffView(
	staff: StaffMember,
	stored: StoredSubmission
): StaffSubmission {
	return {
		...viewOf(stored),
		answeredBy: stored.answeredBy?.name ?? null,
		face: stored.face,
		mayAnswer: stored.status === "open" && staff.id !== stored.userId,
		name: stored.name,
		steamId: stored.steamId,
	};
}

/** The queue: the ones that wait, oldest first, or the newest answers. */
export async function readSubmissionQueue(
	db: Db,
	staff: StaffMember,
	{
		after = null,
		limit,
		show,
	}: { after?: ListCursor | null; limit: number; show: ReviewShow }
): Promise<StaffSubmissionsAnswer> {
	const list =
		show === "waiting"
			? submissions(db)
					.find({
						...behindCursor<StoredSubmission>("sentAt", "oldest first", after),
						status: "open",
					})
					.sort({ sentAt: 1, _id: 1 })
			: submissions(db)
					.find({
						...behindCursor<StoredSubmission>(
							"answeredAt",
							"newest first",
							after
						),
						status: { $in: ["accepted", "declined"] },
					})
					.sort({ answeredAt: -1, _id: -1 });
	const [found, waiting] = await Promise.all([
		list.limit(limit + 1).toArray(),
		countWaitingSubmissions(db),
	]);
	const { next, rows } = listPageOf(found, limit, (row) =>
		show === "waiting" ? row.sentAt : (row.answeredAt ?? row.sentAt)
	);
	return {
		more: next !== null,
		next,
		submissions: rows.map((row) => staffView(staff, row)),
		waiting,
	};
}

/** Answers a submission that waits, once, and tells the merc. */
export async function answerSubmission(
	db: Db,
	staff: StaffMember,
	id: string,
	answer: { accept: boolean; reason: string },
	now: Date
): Promise<
	| { ok: false; reason: "answered" | "missing" | "own" }
	| { ok: true; submission: StaffSubmission }
> {
	const stored = await submissions(db).findOne({ _id: id });
	if (!stored) {
		return { ok: false, reason: "missing" };
	}
	if (stored.status !== "open") {
		return { ok: false, reason: "answered" };
	}
	if (staff.id === stored.userId) {
		return { ok: false, reason: "own" };
	}
	const change = {
		answeredAt: now,
		answeredBy: { id: staff.id, name: staff.name },
		reason: answer.reason,
		status: answer.accept ? ("accepted" as const) : ("declined" as const),
	};
	const written = await submissions(db).updateOne(
		{ _id: id, status: "open" },
		{ $set: change }
	);
	if (written.modifiedCount !== 1) {
		return { ok: false, reason: "answered" };
	}
	const result = answer.accept
		? `${stored.title} is on your creator page.`
		: `${stored.title} was declined.`;
	await notifyDb(
		db,
		stored.steamId,
		{
			body: answer.reason ? `${result} ${answer.reason}` : result,
			dedupeKey: `submission:${id}`,
			kind: "announcement",
			link: answer.accept
				? creatorHref(stored.steamId)
				: `${CREATORS_HREF}/submit`,
			// The reason is staff's words: read on the site, not a lock screen.
			pushBody: result,
			title: "Workshop item",
		},
		now
	);
	return { ok: true, submission: staffView(staff, { ...stored, ...change }) };
}

/** The accepted items, newest first: of one creator, or of everybody by
 * Steam ID. */
export async function readAcceptedItems(
	db: Db,
	steamId?: string
): Promise<ReadonlyMap<string, CreatorItem[]>> {
	const rows = await submissions(db)
		.find({ status: "accepted", ...(steamId ? { steamId } : {}) })
		.sort({ answeredAt: -1 })
		.limit(ACCEPTED_MAX)
		.toArray();
	const items = new Map<string, CreatorItem[]>();
	for (const row of rows) {
		items.set(row.steamId, [...(items.get(row.steamId) ?? []), itemOf(row)]);
	}
	return items;
}
