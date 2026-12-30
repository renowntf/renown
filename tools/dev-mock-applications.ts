// Applications in the mock API (see dev-mock-api.ts and game-data
// applications.ts). EXAMPLE DATA ONLY, kept in memory until the mock stops:
// what the example merc sends stands in their list and in the staff queue.
//
//   MOCK_APPLY=ready      (default) every need is met
//   MOCK_APPLY=needs      hours and account age fall short
//   MOCK_APPLY=pending    one application waits
//   MOCK_APPLY=declined   one was declined five days ago: the waiting time
//   MOCK_APPLY=accepted   one was accepted long ago
//   MOCK_APPLY=closed     no role takes applications
//
// The staff queue and the limits need MOCK_STAFF (dev-mock-staff.ts).

import {
	APPLICATION_ROLE_INFO,
	APPLICATION_ROLES,
	type ApplicationLimitsAnswer,
	type ApplicationRole,
	type ApplicationStatus,
	type ApplicationsAnswer,
	applicationChecks,
	applicationLimitsOf,
	applicationState,
	isApplicationRole,
	mayOpen,
	parseApplicationInput,
	parseApplicationLimits,
	type StaffApplication,
	type StaffApplicationsAnswer,
	staffRoleOf,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { DAY, HOUR } from "./dev-mock/time";
import { EXAMPLE_MERC } from "./dev-mock-examples";

const mode = process.env.MOCK_APPLY ?? "ready";
const staff = staffRoleOf(process.env.MOCK_STAFF);
const OWN = "/api/renown/applications";
const QUEUE = "/api/renown/admin/applications";
const ANSWER = /^\/api\/renown\/admin\/applications\/([^/]+)\/answer$/;
const START = Date.now();

const short = mode === "needs";
const SIGNALS = {
	accountMadeAt: START - (short ? 12 : 214) * DAY,
	banEndsAt: null,
	playedSeconds: (short ? 9 : 63) * 3600,
};

const limits: ApplicationLimitsAnswer = {
	changed: null,
	limits: applicationLimitsOf(null),
};
if (mode === "closed") {
	for (const role of APPLICATION_ROLES) {
		limits.limits[role] = { ...limits.limits[role], open: false };
	}
}

const checksOf = (role: ApplicationRole) =>
	applicationChecks(SIGNALS, limits.limits[role], Date.now());

const MOD_WORDS =
	"I am online most evenings from 18:00 to 23:00 CET and I play Missions the most. I moderated a chat of 400 people for two years, so I know when to warn and when to mute.";
const MAKER_WORDS =
	"I make maps for Mann vs. Machine. My newest one is a night map in a harbour with two bomb paths. I want to make missions for it that fit a party of six.";

function sent(
	steamId: string,
	name: string,
	role: ApplicationRole,
	agoMs: number,
	answer?: { reason: string; status: ApplicationStatus }
): StaffApplication {
	return {
		answeredAt: answer ? new Date(START - agoMs + 4 * HOUR).toISOString() : null,
		answeredBy: answer ? "Example Admin" : null,
		checks: checksOf(role),
		id: `${steamId}-1`,
		image: null,
		mayAnswer: false,
		name,
		reason: answer?.reason ?? "",
		role,
		sentAt: new Date(START - agoMs).toISOString(),
		status: answer?.status ?? "open",
		steamId,
		text: role === "mod" ? MOD_WORDS : MAKER_WORDS,
		work:
			role === "creator"
				? "https://steamcommunity.com/app/440/workshop/"
				: null,
	};
}

const { displayName, steamId: OWN_ID } = EXAMPLE_MERC;
const LONG_AGO = 60 * DAY;
const own: Record<string, StaffApplication> = {
	accepted: sent(OWN_ID, displayName, "mod", LONG_AGO, {
		reason: "Welcome. We talk on Discord this weekend.",
		status: "accepted",
	}),
	declined: sent(OWN_ID, displayName, "mod", 5 * DAY, {
		reason: "We have enough moderators in your hours right now.",
		status: "declined",
	}),
	pending: sent(OWN_ID, displayName, "mod", 7 * HOUR),
};

let list: StaffApplication[] = [
	sent("76561198000001001", "Example Heavy", "mod", 30 * HOUR),
	sent("76561198000001002", "Example Medic", "creator", 9 * HOUR),
	sent("76561198000001003", "Example Spy", "mod", 9 * DAY, {
		reason: "You were muted in chat last week. Try again later.",
		status: "declined",
	}),
	...(own[mode] ? [own[mode]] : []),
];

const waits = () => list.filter((entry) => entry.status === "open");
export const mockApplicationsWaiting = () => waits().length;

function ownAnswer(): ApplicationsAnswer {
	const applications = list
		.filter((entry) => entry.steamId === OWN_ID)
		.sort((a, b) => b.sentAt.localeCompare(a.sentAt));
	return {
		applications,
		roles: APPLICATION_ROLES.map((role) => {
			const checks = checksOf(role);
			return {
				checks,
				role,
				state: applicationState({
					applications,
					checks,
					limits: limits.limits[role],
					now: Date.now(),
					role,
				}),
			};
		}),
	};
}

async function sendOwn(request: Request): Promise<MockAnswer> {
	const input = parseApplicationInput(await readJsonBody(request));
	if (!input) {
		return refuse("Fill in the whole form first", 400);
	}
	const { applications, roles } = ownAnswer();
	if (roles.find((each) => each.role === input.role)?.state.kind !== "ready") {
		return refuse("You already have an application that waits", 409);
	}
	const next = sent(OWN_ID, displayName, input.role, 0);
	list = [
		...list,
		{
			...next,
			...input,
			id: `${OWN_ID}-${applications.length + 1}`,
			sentAt: new Date().toISOString(),
		},
	];
	return { body: ownAnswer(), status: 201 };
}

const mayAnswer = (entry: StaffApplication) =>
	entry.status === "open" &&
	entry.steamId !== OWN_ID &&
	mayOpen(staff, APPLICATION_ROLE_INFO[entry.role].answeredBy);

function queue(params: URLSearchParams): StaffApplicationsAnswer {
	const answered = params.get("show") === "answered";
	const rows = answered
		? list
				.filter((entry) => entry.status !== "open")
				.sort((a, b) =>
					(b.answeredAt ?? "").localeCompare(a.answeredAt ?? "")
				)
		: waits().sort((a, b) => a.sentAt.localeCompare(b.sentAt));
	return {
		applications: rows.map((entry) => ({
			...entry,
			mayAnswer: mayAnswer(entry),
		})),
		more: false,
		next: null,
		waiting: mockApplicationsWaiting(),
	};
}

async function answerOne(request: Request, id: string): Promise<MockAnswer> {
	const entry = list.find((each) => each.id === id);
	if (!(entry && mayAnswer(entry))) {
		return refuse("This application already has an answer", 409);
	}
	const { accept, reason } = await readJsonBody(request);
	const application: StaffApplication = {
		...entry,
		answeredAt: new Date().toISOString(),
		answeredBy: displayName,
		mayAnswer: false,
		reason: typeof reason === "string" ? reason : "",
		status: accept === true ? "accepted" : "declined",
	};
	list = list.map((each) => (each.id === id ? application : each));
	return ok({ application });
}

async function saveLimits(request: Request): Promise<MockAnswer> {
	const body = await readJsonBody(request);
	const next = parseApplicationLimits(body.limits);
	if (staff !== "admin") {
		return refuse("Admins only", 403);
	}
	if (!(next && isApplicationRole(body.role))) {
		return refuse("A limit is not a whole number in its range", 400);
	}
	limits.limits[body.role] = next;
	limits.changed = { at: new Date().toISOString(), by: displayName };
	return ok(limits);
}

export function handleMockApplications(
	request: Request,
	signedIn: boolean
): MockAnswer | Promise<MockAnswer> | null {
	const { pathname, searchParams } = new URL(request.url);
	const post = request.method === "POST";
	if (pathname === OWN) {
		if (!signedIn) {
			return refuse("Sign in required", 401);
		}
		return post ? sendOwn(request) : ok(ownAnswer());
	}
	if (!pathname.startsWith(QUEUE)) {
		return null;
	}
	if (!(signedIn && staff)) {
		return refuse("Not staff", 403);
	}
	if (pathname === QUEUE) {
		return ok(queue(searchParams));
	}
	if (pathname === `${QUEUE}/limits`) {
		return post ? saveLimits(request) : ok(limits);
	}
	const id = ANSWER.exec(pathname)?.[1];
	return id && post ? answerOne(request, decodeURIComponent(id)) : null;
}
