// Applications (renown.tf/apply): a merc asks to become a moderator or a
// creator. Each role has needs (hours played, account age, no recent bans),
// checked against what the server knows about the merc, never against what
// the browser says. Staff answer by hand on /admin/applications. An accepted
// application gives no staff rights: an admin does that on the Team page.
//
// The rules are plain functions over plain data: signals and limits go in,
// checks and a state come out. Nothing here reads a database or a clock, so
// another site can use the same rules with its own signals.

import type { AdminArea } from "./admin-access";
import { isRecord, isWholeIn } from "./lib/numbers";

export const APPLICATION_ROLES = ["mod", "creator"] as const;
export type ApplicationRole = (typeof APPLICATION_ROLES)[number];

export interface ApplicationRoleInfo {
	/** The admin area that may answer: only the team area adds a mod. */
	answeredBy: AdminArea;
	/** What the form asks for. */
	ask: string;
	label: string;
	/** What the role does, in one sentence. */
	line: string;
	/** The words over the link to their work; null when none is asked. */
	work: string | null;
}

export const APPLICATION_ROLE_INFO: Readonly<
	Record<ApplicationRole, ApplicationRoleInfo>
> = {
	creator: {
		answeredBy: "applications",
		ask: "What do you make, and what do you want to make for Renown?",
		label: "Creator",
		line: "Make maps, missions, art or videos for Renown.",
		work: "A link to your work",
	},
	mod: {
		answeredBy: "team",
		ask: "Why do you want to help, and when are you online?",
		label: "Moderator",
		line: "Keep chat and the servers fair, and answer reports.",
		work: null,
	},
};

/** What a role asks for. A need of 0 is off. */
export interface ApplicationLimits {
	/** Days since the site account was made. */
	accountDays: number;
	/** Days without a ban. */
	banDays: number;
	/** Hours played on Renown servers. */
	hours: number;
	/** Whether the role takes applications now. */
	open: boolean;
	/** Days to wait after an answer before the next application. */
	waitDays: number;
}

export type ApplicationLimitsByRole = Record<
	ApplicationRole,
	ApplicationLimits
>;

/** The limits until an admin sets others. */
export const DEFAULT_APPLICATION_LIMITS: Readonly<ApplicationLimitsByRole> = {
	creator: { accountDays: 7, banDays: 30, hours: 2, open: true, waitDays: 14 },
	mod: { accountDays: 30, banDays: 90, hours: 20, open: true, waitDays: 30 },
};

export type ApplicationLimitKey = Exclude<keyof ApplicationLimits, "open">;

/** The number fields of the limits form, in its order. */
export const APPLICATION_LIMIT_FIELDS: readonly {
	key: ApplicationLimitKey;
	label: string;
	max: number;
}[] = [
	{ key: "hours", label: "Hours played", max: 10_000 },
	{ key: "accountDays", label: "Account age in days", max: 3650 },
	{ key: "banDays", label: "Days without a ban", max: 3650 },
	{ key: "waitDays", label: "Days to wait after an answer", max: 365 },
];

export const APPLICATION_TEXT_MIN = 40;
export const APPLICATION_TEXT_MAX = 1500;
export const APPLICATION_WORK_MAX = 300;
export const APPLICATION_REASON_MIN = 3;
export const APPLICATION_REASON_MAX = 500;

export function isApplicationRole(value: unknown): value is ApplicationRole {
	return APPLICATION_ROLES.some((role) => role === value);
}

const HOUR_S = 3600;
const DAY_MS = 86_400_000;

/** What the server knows about a merc; it never comes from the browser. */
export interface ApplicationSignals {
	/** When the site account was made; null when that is not known. */
	accountMadeAt: number | null;
	/** The end of the newest ban, `Infinity` while one is in force, null
	 *  without any. */
	banEndsAt: number | null;
	playedSeconds: number;
}

export const APPLICATION_NEEDS = ["hours", "account", "bans"] as const;
export type ApplicationNeed = (typeof APPLICATION_NEEDS)[number];

/** One need of a role, checked. */
export interface ApplicationCheck {
	/** What the merc has, capped at nothing: 340 of 20 hours is 340. */
	have: number;
	key: ApplicationNeed;
	met: boolean;
	need: number;
}

const days = (from: number, now: number) =>
	Math.max(0, Math.floor((now - from) / DAY_MS));

/** A role's needs against the merc's real numbers; a need of 0 is left out. */
export function applicationChecks(
	signals: ApplicationSignals,
	limits: ApplicationLimits,
	now: number
): ApplicationCheck[] {
	const checks: ApplicationCheck[] = [];
	const add = (key: ApplicationNeed, need: number, have: number) => {
		if (need > 0) {
			checks.push({ have, key, met: have >= need, need });
		}
	};
	add("hours", limits.hours, Math.floor(signals.playedSeconds / HOUR_S));
	add(
		"account",
		limits.accountDays,
		signals.accountMadeAt === null ? 0 : days(signals.accountMadeAt, now)
	);
	add(
		"bans",
		limits.banDays,
		signals.banEndsAt === null ? limits.banDays : days(signals.banEndsAt, now)
	);
	return checks;
}

const plural = (count: number, one: string) =>
	`${count} ${one}${count === 1 ? "" : "s"}`;

/** A need in words: what is asked, and how the merc stands. */
export function applicationCheckWords(check: ApplicationCheck): {
	label: string;
	stand: string;
} {
	const left = Math.max(0, check.need - check.have);
	if (check.key === "hours") {
		return {
			label: `${plural(check.need, "hour")} played on Renown`,
			stand: check.met
				? `You played ${plural(check.have, "hour")}.`
				: `You played ${plural(check.have, "hour")}. ${left} to go.`,
		};
	}
	if (check.key === "account") {
		return {
			label: `An account ${plural(check.need, "day")} old`,
			stand: check.met
				? `Yours is ${plural(check.have, "day")} old.`
				: `Yours is ${plural(check.have, "day")} old. ${left} to go.`,
		};
	}
	return {
		label: `No ban in the last ${plural(check.need, "day")}`,
		stand: check.met
			? "You have none."
			: `${plural(left, "day")} to go after your last ban ends.`,
	};
}

export const APPLICATION_STATUSES = ["open", "accepted", "declined"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** An application as the merc who sent it reads it. */
export interface Application {
	/** ISO time of the answer; null while it waits. */
	answeredAt: string | null;
	id: string;
	/** What staff wrote with the answer. */
	reason: string;
	role: ApplicationRole;
	sentAt: string;
	status: ApplicationStatus;
	text: string;
	work: string | null;
}

/**
 * Where a merc stands with a role:
 * - closed: the role takes no applications now;
 * - pending: they have an application that waits, for this role or another;
 * - waiting: they got an answer, and may apply again at `until`;
 * - needs: a need is not met;
 * - ready: they may apply.
 */
export type ApplicationState =
	| { kind: "closed" | "needs" | "pending" | "ready" }
	| { kind: "waiting"; until: string };

/** Where a merc stands with a role, from their applications and its needs. */
export function applicationState(input: {
	applications: readonly Pick<Application, "answeredAt" | "role" | "status">[];
	checks: readonly ApplicationCheck[];
	limits: ApplicationLimits;
	now: number;
	role: ApplicationRole;
}): ApplicationState {
	const { applications, checks, limits, now, role } = input;
	if (applications.some((entry) => entry.status === "open")) {
		return { kind: "pending" };
	}
	// No date to come back on while nobody knows when the role opens again.
	if (!limits.open) {
		return { kind: "closed" };
	}
	const answered = applications
		.filter((entry) => entry.role === role && entry.answeredAt)
		.map((entry) => Date.parse(entry.answeredAt as string));
	const until = Math.max(...answered) + limits.waitDays * DAY_MS;
	if (until > now) {
		return { kind: "waiting", until: new Date(until).toISOString() };
	}
	return { kind: checks.every((check) => check.met) ? "ready" : "needs" };
}

/** What a merc sends. */
export interface ApplicationInput {
	role: ApplicationRole;
	text: string;
	work: string | null;
}

/** An https address with a host, no name or password in it; else null. */
export function httpsLink(value: unknown, max: number): string | null {
	if (typeof value !== "string" || value.trim().length > max) {
		return null;
	}
	try {
		const url = new URL(value.trim());
		return url.protocol === "https:" &&
			url.hostname.includes(".") &&
			!url.username &&
			!url.password &&
			url.href.length <= max
			? url.href
			: null;
	} catch {
		return null;
	}
}

/** What is wrong with the form's words, for the merc; null when nothing is. */
export function applicationProblem(input: {
	role: ApplicationRole;
	text: string;
	work: string;
}): string | null {
	const length = input.text.trim().length;
	if (length < APPLICATION_TEXT_MIN) {
		return `Write at least ${APPLICATION_TEXT_MIN} letters.`;
	}
	if (length > APPLICATION_TEXT_MAX) {
		return `Write at most ${APPLICATION_TEXT_MAX} letters.`;
	}
	if (
		APPLICATION_ROLE_INFO[input.role].work &&
		!httpsLink(input.work, APPLICATION_WORK_MAX)
	) {
		return "Add a link to your work. It starts with https://";
	}
	return null;
}

/** An application the browser sent, cleaned; null when it is not one. */
export function parseApplicationInput(value: unknown): ApplicationInput | null {
	if (
		!(
			isRecord(value) &&
			isApplicationRole(value.role) &&
			typeof value.text === "string"
		)
	) {
		return null;
	}
	const { role, text } = value;
	const work = typeof value.work === "string" ? value.work : "";
	if (applicationProblem({ role, text, work })) {
		return null;
	}
	return {
		role,
		text: text.replace(/\r\n?/g, "\n").trim(),
		work: APPLICATION_ROLE_INFO[role].work
			? httpsLink(work, APPLICATION_WORK_MAX)
			: null,
	};
}

/** One role's limits from untrusted input; null when a number is wrong. */
export function parseApplicationLimits(
	value: unknown
): ApplicationLimits | null {
	if (!(isRecord(value) && typeof value.open === "boolean")) {
		return null;
	}
	const limits = { open: value.open } as ApplicationLimits;
	for (const { key, max } of APPLICATION_LIMIT_FIELDS) {
		const number = value[key];
		if (!isWholeIn(number, 0, max)) {
			return null;
		}
		limits[key] = number;
	}
	return limits;
}

/** Every role's limits as stored; a role with none has the defaults. */
export function applicationLimitsOf(value: unknown): ApplicationLimitsByRole {
	const stored = isRecord(value) ? value : {};
	return {
		creator:
			parseApplicationLimits(stored.creator) ??
			DEFAULT_APPLICATION_LIMITS.creator,
		mod: parseApplicationLimits(stored.mod) ?? DEFAULT_APPLICATION_LIMITS.mod,
	};
}
