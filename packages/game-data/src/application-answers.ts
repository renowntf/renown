// The answers of the application routes (applications.ts has the rules), and
// how the site reads them: an answer that is not one is null, never a crash.

import {
	APPLICATION_NEEDS,
	APPLICATION_STATUSES,
	APPLICATION_WORK_MAX,
	type Application,
	type ApplicationCheck,
	type ApplicationLimitsByRole,
	type ApplicationRole,
	type ApplicationState,
	applicationLimitsOf,
	httpsLink,
	isApplicationRole,
} from "./applications";
import { playerNameText } from "./chat";
import { isRecord, positiveWhole } from "./lib/numbers";

/** One role on the apply page. */
export interface ApplicationRoleView {
	checks: ApplicationCheck[];
	role: ApplicationRole;
	state: ApplicationState;
}

/** The answer of GET and POST /api/renown/applications. */
export interface ApplicationsAnswer {
	/** The merc's own applications, newest first. */
	applications: Application[];
	roles: ApplicationRoleView[];
}

const str = (value: unknown): string | null =>
	typeof value === "string" ? value : null;

function parseCheck(value: unknown): ApplicationCheck | null {
	const key = isRecord(value)
		? APPLICATION_NEEDS.find((need) => need === value.key)
		: undefined;
	return isRecord(value) && key
		? {
				have: positiveWhole(value.have),
				key,
				met: value.met === true,
				need: positiveWhole(value.need),
			}
		: null;
}

function parseChecks(value: unknown): ApplicationCheck[] {
	return Array.isArray(value)
		? value.flatMap((entry) => parseCheck(entry) ?? [])
		: [];
}

function parseState(value: unknown): ApplicationState | null {
	if (!isRecord(value)) {
		return null;
	}
	const { kind } = value;
	if (kind === "waiting") {
		const until = str(value.until);
		return until ? { kind, until } : null;
	}
	return kind === "closed" ||
		kind === "needs" ||
		kind === "pending" ||
		kind === "ready"
		? { kind }
		: null;
}

/** One application, or null when it is not one. */
export function parseApplication(value: unknown): Application | null {
	if (!(isRecord(value) && isApplicationRole(value.role))) {
		return null;
	}
	const id = str(value.id);
	const sentAt = str(value.sentAt);
	const status = APPLICATION_STATUSES.find((each) => each === value.status);
	return id && sentAt && status
		? {
				answeredAt: str(value.answeredAt),
				id,
				reason: str(value.reason) ?? "",
				role: value.role,
				sentAt,
				status,
				text: str(value.text) ?? "",
				// It becomes a link: only an https one.
				work: httpsLink(value.work, APPLICATION_WORK_MAX),
			}
		: null;
}

/** The apply page's answer, or null when it is not one. */
export function parseApplicationsAnswer(
	value: unknown
): ApplicationsAnswer | null {
	if (
		!(
			isRecord(value) &&
			Array.isArray(value.roles) &&
			Array.isArray(value.applications)
		)
	) {
		return null;
	}
	return {
		applications: value.applications.flatMap(
			(entry) => parseApplication(entry) ?? []
		),
		roles: value.roles.flatMap((entry) => {
			const state = isRecord(entry) ? parseState(entry.state) : null;
			return isRecord(entry) && isApplicationRole(entry.role) && state
				? [{ checks: parseChecks(entry.checks), role: entry.role, state }]
				: [];
		}),
	};
}

/** An application as staff read it. */
export interface StaffApplication extends Application {
	/** Who answered; null while it waits. */
	answeredBy: string | null;
	/** How the needs stood when it was sent. */
	checks: ApplicationCheck[];
	image: string | null;
	/** Whether this staff member may answer it. */
	mayAnswer: boolean;
	name: string;
	steamId: string;
}

/** Which part of the queue a staff read asks for. */
export const REVIEW_SHOWS = ["waiting", "answered"] as const;
export type ReviewShow = (typeof REVIEW_SHOWS)[number];

/** The answer of GET /api/renown/admin/applications. */
export interface StaffApplicationsAnswer {
	applications: StaffApplication[];
	/** There are more than this answer holds. */
	more: boolean;
	/** What the next page is asked with; null on the last one. */
	next: string | null;
	/** How many wait, whatever part this is. */
	waiting: number;
}

function parseStaffApplication(value: unknown): StaffApplication | null {
	const application = parseApplication(value);
	const steamId = isRecord(value) ? str(value.steamId) : null;
	return application && steamId && isRecord(value)
		? {
				...application,
				answeredBy: playerNameText(value.answeredBy),
				checks: parseChecks(value.checks),
				image: str(value.image),
				mayAnswer: value.mayAnswer === true,
				name: playerNameText(value.name) ?? "",
				steamId,
			}
		: null;
}

/** The staff queue's answer, or null when it is not one. */
export function parseStaffApplications(
	value: unknown
): StaffApplicationsAnswer | null {
	return isRecord(value) && Array.isArray(value.applications)
		? {
				applications: value.applications.flatMap(
					(entry) => parseStaffApplication(entry) ?? []
				),
				more: value.more === true,
				next: str(value.next),
				waiting: positiveWhole(value.waiting),
			}
		: null;
}

/** The answer of GET and POST /api/renown/admin/applications/limits. */
export interface ApplicationLimitsAnswer {
	/** Who changed them last, and when; null while nobody did. */
	changed: { at: string; by: string } | null;
	limits: ApplicationLimitsByRole;
}

/** The limits' answer, or null when it is not one. */
export function parseApplicationLimitsAnswer(
	value: unknown
): ApplicationLimitsAnswer | null {
	if (!(isRecord(value) && isRecord(value.limits))) {
		return null;
	}
	const at = isRecord(value.changed) ? str(value.changed.at) : null;
	return {
		changed:
			at && isRecord(value.changed)
				? { at, by: playerNameText(value.changed.by) ?? "" }
				: null,
		limits: applicationLimitsOf(value.limits),
	};
}
