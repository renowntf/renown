import {
	APPLICATION_LIMIT_FIELDS,
	APPLICATION_ROLE_INFO,
	APPLICATION_ROLES,
	type Application,
	type ApplicationCheck,
	type ApplicationInput,
	type ApplicationLimits,
	type ApplicationLimitsAnswer,
	type ApplicationLimitsByRole,
	type ApplicationRole,
	type ApplicationRoleView,
	type ApplicationStatus,
	type ApplicationsAnswer,
	applicationChecks,
	applicationLimitsOf,
	applicationState,
	mayOpen,
	type ReviewShow,
	type StaffApplication,
	type StaffApplicationsAnswer,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import type { StaffMember } from "../admin-access";
import { behindCursor, type ListCursor, listPageOf } from "../lib/list-cursor";
import { insertOnce } from "../lib/mongo-once";
import { softly } from "../lib/or-default";
import { notifyDb } from "../notification-store";
import { Database } from "../services/database";
import { readApplicationSignals } from "./application-signals";

// Applications to become a moderator or a creator (game-data
// applications.ts has the rules).
//
//   renown_applications         one per application, `_id` "<steam id>-<n>":
//                               a merc's first is n 1, their next n 2. The
//                               next one starts only when the last one has
//                               its answer, so two sent at once are the same
//                               id and MongoDB keeps one.
//   renown_application_limits   one document, what each role asks for
//
// An answer only lands on an application that still waits, so a second one
// changes nothing. No answer changes a role: an admin does that by hand on
// the Team page.

const APPLICATIONS = "renown_applications";
const LIMITS = "renown_application_limits";
const LIMITS_ID = "limits";
/** Tries of a save when the other role is saved at the same moment. */
const LIMIT_TRIES = 5;
/** The most of a merc's own applications their page lists. */
const OWN_MAX = 50;

export interface StoredApplication {
	_id: string;
	answeredAt: Date | null;
	answeredBy: { id: string; name: string } | null;
	/** How the needs stood when it was sent. */
	checks: ApplicationCheck[];
	image: string | null;
	n: number;
	name: string;
	reason: string;
	role: ApplicationRole;
	sentAt: Date;
	status: ApplicationStatus;
	steamId: string;
	text: string;
	userId: string;
	work: string | null;
}

interface StoredLimits extends ApplicationLimitsByRole {
	_id: string;
	changedAt: Date;
	changedBy: { id: string; name: string };
}

/** The merc who applies, from their session. */
export interface Applicant {
	image: string | null;
	name: string;
	steamId: string;
	userId: string;
}

const applications = (db: Db) => db.collection<StoredApplication>(APPLICATIONS);

export const ensureApplicationIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			await applications(db).createIndex({ steamId: 1, n: -1 });
			await applications(db).createIndex({ status: 1, sentAt: 1 });
			await applications(db).createIndex({ status: 1, answeredAt: -1 });
		})
		.pipe(
			softly("Renown could not create the application indexes", () => undefined)
		);
});

function viewOf(stored: StoredApplication): Application {
	return {
		answeredAt: stored.answeredAt?.toISOString() ?? null,
		id: stored._id,
		reason: stored.reason,
		role: stored.role,
		sentAt: stored.sentAt.toISOString(),
		status: stored.status,
		text: stored.text,
		work: stored.work,
	};
}

async function readLimits(db: Db): Promise<StoredLimits | null> {
	return await db.collection<StoredLimits>(LIMITS).findOne({ _id: LIMITS_ID });
}

function limitsAnswer(stored: StoredLimits | null): ApplicationLimitsAnswer {
	return {
		changed: stored
			? { at: stored.changedAt.toISOString(), by: stored.changedBy.name }
			: null,
		limits: applicationLimitsOf(stored),
	};
}

export async function readApplicationLimits(
	db: Db
): Promise<ApplicationLimitsAnswer> {
	return limitsAnswer(await readLimits(db));
}

const sameLimits = (one: ApplicationLimits, other: ApplicationLimits) =>
	one.open === other.open &&
	APPLICATION_LIMIT_FIELDS.every(({ key }) => one[key] === other[key]);

/** Sets one role's limits; the other role keeps its own. `from` is what the
 * change was made from: null when that role has other limits by now. */
export async function saveApplicationLimits(
	db: Db,
	by: StaffMember,
	role: ApplicationRole,
	{ from, to }: { from: ApplicationLimits; to: ApplicationLimits },
	now: Date
): Promise<ApplicationLimitsAnswer | null> {
	const collection = db.collection<StoredLimits>(LIMITS);
	const fields = {
		changedAt: now,
		changedBy: { id: by.id, name: by.name },
		...(role === "mod" ? { mod: to } : { creator: to }),
	};
	for (let attempt = 0; attempt < LIMIT_TRIES; attempt++) {
		const stored = await readLimits(db);
		const current = applicationLimitsOf(stored)[role];
		if (sameLimits(current, to)) {
			return limitsAnswer(stored);
		}
		if (!sameLimits(current, from)) {
			return null;
		}
		const written = stored
			? (
					await collection.updateOne(
						{ _id: LIMITS_ID, changedAt: stored.changedAt },
						{ $set: fields }
					)
				).matchedCount === 1
			: await insertOnce(collection, LIMITS_ID, fields);
		if (written) {
			return await readApplicationLimits(db);
		}
	}
	throw new Error("The application limits could not be written");
}

/** A merc's applications, newest first, and where they stand with each role. */
async function standOf(db: Db, applicant: Applicant, now: Date) {
	const [own, stored, signals] = await Promise.all([
		applications(db)
			.find({ steamId: applicant.steamId })
			.sort({ n: -1 })
			.limit(OWN_MAX)
			.toArray(),
		readLimits(db),
		readApplicationSignals(db, applicant, now),
	]);
	const views = own.map(viewOf);
	const limits = applicationLimitsOf(stored);
	const at = now.getTime();
	const roles = APPLICATION_ROLES.map((role): ApplicationRoleView => {
		const checks = applicationChecks(signals, limits[role], at);
		return {
			checks,
			role,
			state: applicationState({
				applications: views,
				checks,
				limits: limits[role],
				now: at,
				role,
			}),
		};
	});
	return { answer: { applications: views, roles }, last: own[0]?.n ?? 0 };
}

export async function readOwnApplications(
	db: Db,
	applicant: Applicant,
	now: Date
): Promise<ApplicationsAnswer> {
	return (await standOf(db, applicant, now)).answer;
}

export type SendRefusal = "closed" | "needs" | "pending" | "waiting";

/** Sends an application, when the merc may apply for the role right now. */
export async function sendApplication(
	db: Db,
	applicant: Applicant,
	input: ApplicationInput,
	now: Date
): Promise<
	{ answer: ApplicationsAnswer; ok: true } | { ok: false; reason: SendRefusal }
> {
	const { answer, last } = await standOf(db, applicant, now);
	const view = answer.roles.find((each) => each.role === input.role);
	const kind = view?.state.kind ?? "closed";
	if (!view || kind !== "ready") {
		return { ok: false, reason: kind === "ready" ? "closed" : kind };
	}
	const n = last + 1;
	const written = await insertOnce(
		applications(db),
		`${applicant.steamId}-${n}`,
		{
			answeredAt: null,
			answeredBy: null,
			checks: view.checks,
			image: applicant.image,
			n,
			name: applicant.name,
			reason: "",
			role: input.role,
			sentAt: now,
			status: "open",
			steamId: applicant.steamId,
			text: input.text,
			userId: applicant.userId,
			work: input.work,
		}
	);
	return written
		? { answer: await readOwnApplications(db, applicant, now), ok: true }
		: { ok: false, reason: "pending" };
}

/** How many applications wait for an answer. */
export async function countWaiting(db: Db): Promise<number> {
	return await applications(db).countDocuments({ status: "open" });
}

function mayAnswer(staff: StaffMember, stored: StoredApplication): boolean {
	return (
		staff.id !== stored.userId &&
		mayOpen(staff.role, APPLICATION_ROLE_INFO[stored.role].answeredBy)
	);
}

function staffView(
	staff: StaffMember,
	stored: StoredApplication
): StaffApplication {
	return {
		...viewOf(stored),
		answeredBy: stored.answeredBy?.name ?? null,
		checks: stored.checks,
		image: stored.image,
		mayAnswer: stored.status === "open" && mayAnswer(staff, stored),
		name: stored.name,
		steamId: stored.steamId,
	};
}

/** The queue: the ones that wait, oldest first, or the newest answers. */
export async function readApplicationQueue(
	db: Db,
	staff: StaffMember,
	{
		after = null,
		limit,
		show,
	}: { after?: ListCursor | null; limit: number; show: ReviewShow }
): Promise<StaffApplicationsAnswer> {
	const list =
		show === "waiting"
			? applications(db)
					.find({
						...behindCursor<StoredApplication>("sentAt", "oldest first", after),
						status: "open",
					})
					.sort({ sentAt: 1, _id: 1 })
			: applications(db)
					.find({
						...behindCursor<StoredApplication>(
							"answeredAt",
							"newest first",
							after
						),
						status: { $in: ["accepted", "declined"] },
					})
					.sort({ answeredAt: -1, _id: -1 });
	const [found, waiting] = await Promise.all([
		list.limit(limit + 1).toArray(),
		countWaiting(db),
	]);
	const { next, rows } = listPageOf(found, limit, (row) =>
		show === "waiting" ? row.sentAt : (row.answeredAt ?? row.sentAt)
	);
	return {
		applications: rows.map((row) => staffView(staff, row)),
		more: next !== null,
		next,
		waiting,
	};
}

export type AnswerRefusal = "answered" | "missing" | "own" | "role";

/** Answers an application that waits, once, and tells the merc. */
export async function answerApplication(
	db: Db,
	staff: StaffMember,
	id: string,
	answer: { accept: boolean; reason: string },
	now: Date
): Promise<
	| { application: StaffApplication; ok: true }
	| { ok: false; reason: AnswerRefusal }
> {
	const stored = await applications(db).findOne({ _id: id });
	if (!stored) {
		return { ok: false, reason: "missing" };
	}
	if (stored.status !== "open") {
		return { ok: false, reason: "answered" };
	}
	if (!mayAnswer(staff, stored)) {
		return { ok: false, reason: staff.id === stored.userId ? "own" : "role" };
	}
	const change = {
		answeredAt: now,
		answeredBy: { id: staff.id, name: staff.name },
		reason: answer.reason,
		status: answer.accept ? ("accepted" as const) : ("declined" as const),
	};
	const written = await applications(db).updateOne(
		{ _id: id, status: "open" },
		{ $set: change }
	);
	if (written.modifiedCount !== 1) {
		return { ok: false, reason: "answered" };
	}
	const role = APPLICATION_ROLE_INFO[stored.role].label;
	const result = `Your ${role} application was ${change.status}.`;
	await notifyDb(
		db,
		stored.steamId,
		{
			body: answer.reason ? `${result} ${answer.reason}` : result,
			dedupeKey: `application:${id}`,
			kind: "announcement",
			link: `/apply?role=${stored.role}`,
			// The reason is staff's words: read on the site, not a lock screen.
			pushBody: result,
			title: `${role} application`,
		},
		now
	);
	return {
		application: staffView(staff, { ...stored, ...change }),
		ok: true,
	};
}
