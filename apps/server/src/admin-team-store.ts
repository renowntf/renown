import {
	type AdminOverview,
	CHAT_MOD_ACTION_LABELS,
	type ChatModAction,
	hasSecondStep,
	type StaffAction,
	staffRoleOf,
	TEAM_ACTION_LABELS,
	type TeamAction,
	type TeamAnswer,
	type TeamLogEntry,
	type TeamMember,
} from "@renown/game-data";
import type { Db, ObjectId } from "mongodb";

import type { StaffMember } from "./admin-access";
import { countWaiting } from "./applications/application-store";
import {
	CHAT_MOD_LOG,
	CHAT_MUTES,
	CHAT_REPORTS,
} from "./chat/chat-moderation-store";
import { readConfigMarks } from "./config-log";
import { countWaitingSubmissions } from "./creators/submission-store";
import { readPassMarks } from "./pass-store";
import { clearSecondStep, readMethods } from "./second-step-store";
import { storedUserIds } from "./steam-account";
import { readTimerMarks } from "./timer-invalid";
import { readReportMarks } from "./trading/trade-reports";

// The staff team (routes/admin-team.ts) and the Overview's counts and
// latest staff actions (routes/admin-portal.ts).
//
// Only an admin grants or takes back `mod`, and never on an admin or on
// themselves. Every change is kept in `renown_staff_role_log` with who
// changed whom and when, and shows on the Team page and the Overview. An
// admin's reset of someone's two-step sign-in is kept there too, with why.

export const STAFF_ROLE_LOG = "renown_staff_role_log";
/** The most staff actions the Overview and the Team page list. */
export const STAFF_LOG_MAX = 20;
const TEAM_MAX = 200;

interface StoredUser {
	_id: string | ObjectId;
	image?: unknown;
	name?: unknown;
	role?: unknown;
}

interface StoredRoleLog {
	_id: string;
	action: TeamAction;
	at: Date;
	by: { id: string; name: string };
	reason?: string;
	target: { id: string; name: string };
}

interface StoredModLog {
	_id: string;
	action: ChatModAction;
	at: Date;
	by: { name: string };
	reason: string;
	target: { name: string } | null;
}

const users = (db: Db) => db.collection<StoredUser>("user");
const roleLog = (db: Db) => db.collection<StoredRoleLog>(STAFF_ROLE_LOG);

const nameOf = (user: StoredUser): string =>
	typeof user.name === "string" ? user.name : "";

function logEntryOf(entry: StoredRoleLog): TeamLogEntry {
	return {
		action: entry.action,
		at: entry.at.toISOString(),
		by: entry.by,
		id: entry._id,
		...(entry.reason ? { reason: entry.reason } : {}),
		target: entry.target,
	};
}

async function readRoleLog(db: Db): Promise<StoredRoleLog[]> {
	return roleLog(db).find({}).sort({ at: -1 }).limit(STAFF_LOG_MAX).toArray();
}

/** Every admin and mod, admins first, with the role changes. */
export async function readTeam(db: Db): Promise<TeamAnswer> {
	const [staff, log] = await Promise.all([
		users(db)
			.find({ role: { $in: ["admin", "mod"] } })
			.limit(TEAM_MAX)
			.toArray(),
		readRoleLog(db),
	]);
	const ids = staff.map((user) => String(user._id));
	const methods = await readMethods(db, ids);
	const accounts = ids.length
		? await db
				.collection<{ accountId?: unknown; userId?: unknown }>("account")
				.find({
					providerId: "steam",
					userId: { $in: ids.flatMap(storedUserIds) },
				})
				.limit(ids.length * 2)
				.toArray()
		: [];
	const steamIdOf = new Map(
		accounts.map((account) => [
			String(account.userId),
			String(account.accountId),
		])
	);
	const members = staff.flatMap((user): TeamMember[] => {
		const role = staffRoleOf(user.role);
		const userId = String(user._id);
		const ways = methods.get(userId);
		return role
			? [
					{
						image: typeof user.image === "string" ? user.image : null,
						name: nameOf(user),
						role,
						steamId: steamIdOf.get(userId) ?? null,
						twoStep: ways !== undefined && hasSecondStep(ways),
						userId,
					},
				]
			: [];
	});
	members.sort(
		(a, b) =>
			Number(b.role === "admin") - Number(a.role === "admin") ||
			a.name.localeCompare(b.name)
	);
	return { log: log.map(logEntryOf), members };
}

export type RoleChange =
	| { ok: true; entry: TeamLogEntry }
	| { ok: false; reason: "admin" | "missing" | "self" | "unchanged" };

/**
 * Grants `mod` (role "mod") or takes it back (role null: the account goes
 * back to Better Auth's "user"). Refuses the admin's own account, any admin
 * and an account that already has the role asked for.
 */
export async function changeModRole(
	db: Db,
	by: StaffMember,
	userId: string,
	role: "mod" | null,
	now: Date
): Promise<RoleChange> {
	if (userId === by.id) {
		return { ok: false, reason: "self" };
	}
	const ids = storedUserIds(userId);
	const user = await users(db).findOne({ _id: { $in: ids } });
	if (!user) {
		return { ok: false, reason: "missing" };
	}
	const current = staffRoleOf(user.role);
	if (current === "admin") {
		return { ok: false, reason: "admin" };
	}
	if (current === role) {
		return { ok: false, reason: "unchanged" };
	}
	await users(db).updateOne(
		{ _id: { $in: ids } },
		{ $set: { role: role ?? "user", updatedAt: now } }
	);
	const entry: StoredRoleLog = {
		_id: crypto.randomUUID(),
		action: role ? "grant_mod" : "revoke_mod",
		at: now,
		by: { id: by.id, name: by.name },
		target: { id: String(user._id), name: nameOf(user) },
	};
	await roleLog(db).insertOne(entry);
	return { entry: logEntryOf(entry), ok: true };
}

export type StepReset =
	| { ok: true; entry: TeamLogEntry }
	| { ok: false; reason: "missing" | "nothing" | "self" };

/**
 * Takes away someone's authenticator, passkeys and recovery codes and signs
 * them out everywhere, for a person who lost their device. The log line is
 * written first, so a reset never happens without one.
 */
export async function resetSecondStep(
	db: Db,
	by: StaffMember,
	userId: string,
	reason: string,
	now: Date
): Promise<StepReset> {
	if (userId === by.id) {
		return { ok: false, reason: "self" };
	}
	const user = await users(db).findOne({ _id: { $in: storedUserIds(userId) } });
	if (!user) {
		return { ok: false, reason: "missing" };
	}
	const ways = (await readMethods(db, [userId])).get(userId);
	if (!(ways && hasSecondStep(ways))) {
		return { ok: false, reason: "nothing" };
	}
	const entry: StoredRoleLog = {
		_id: crypto.randomUUID(),
		action: "reset_two_step",
		at: now,
		by: { id: by.id, name: by.name },
		reason,
		target: { id: String(user._id), name: nameOf(user) },
	};
	await roleLog(db).insertOne(entry);
	await clearSecondStep(db, userId);
	return { entry: logEntryOf(entry), ok: true };
}

/** Open chat reports, applications and Workshop items, mutes in force and the
 * newest staff actions. */
export async function readOverview(db: Db, now: Date): Promise<AdminOverview> {
	const mutes = db.collection<{ until: Date | null }>(CHAT_MUTES);
	const [reports, bans, timed, modLog, roles, runs, reviews, passes, desk] =
		await Promise.all([
			db.collection<{ status: string }>(CHAT_REPORTS).countDocuments({
				status: "open",
			}),
			mutes.countDocuments({ until: null }),
			mutes.countDocuments({ until: { $gt: now } }),
			db
				.collection<StoredModLog>(CHAT_MOD_LOG)
				.find({})
				.sort({ at: -1 })
				.limit(STAFF_LOG_MAX)
				.toArray(),
			readRoleLog(db),
			readTimerMarks(db, STAFF_LOG_MAX),
			Promise.all([countWaiting(db), countWaitingSubmissions(db)]),
			readPassMarks(db, STAFF_LOG_MAX),
			Promise.all([
				readConfigMarks(db, STAFF_LOG_MAX),
				readReportMarks(db, STAFF_LOG_MAX),
			]).then((lists) => lists.flat()),
		]);
	const actions: StaffAction[] = [
		...runs,
		...passes,
		...desk,
		...modLog.map((entry) => ({
			at: entry.at.toISOString(),
			by: entry.by.name,
			id: entry._id,
			label: CHAT_MOD_ACTION_LABELS[entry.action] ?? entry.action,
			reason: entry.reason ?? "",
			target: entry.target?.name ?? null,
		})),
		...roles.map((entry) => ({
			at: entry.at.toISOString(),
			by: entry.by.name,
			id: entry._id,
			label: TEAM_ACTION_LABELS[entry.action],
			reason: entry.reason ?? "",
			target: entry.target.name,
		})),
	];
	actions.sort((a, b) => b.at.localeCompare(a.at));
	return {
		actions: actions.slice(0, STAFF_LOG_MAX),
		applications: reviews[0],
		desk,
		mutes: bans + timed,
		passes,
		reports,
		roles: roles.map(logEntryOf),
		runs,
		submissions: reviews[1],
	};
}
