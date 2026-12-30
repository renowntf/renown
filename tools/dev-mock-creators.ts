// Workshop creators in the mock API (see dev-mock-api.ts and game-data
// workshop-submissions.ts). EXAMPLE DATA ONLY, kept in memory until the mock
// stops: what the example merc sends stands in their list and in the queue.
//
//   MOCK_CREATOR=maker     (default) the example merc made one catalog map
//                          and has one accepted item
//   MOCK_CREATOR=pending   and one item of theirs waits
//   MOCK_CREATOR=declined  and one was declined
//   MOCK_CREATOR=none      they made nothing: no shelf, no creator page
//
// The staff queue needs MOCK_STAFF (dev-mock-staff.ts). The mock asks Steam
// nothing: every item that is sent has the same example title.

import {
	type ApplicationStatus,
	type CreatorsAnswer,
	type CreatorView,
	findWorkshopCreator,
	mayOpen,
	parseSubmissionInput,
	type StaffSubmission,
	type StaffSubmissionsAnswer,
	type SubmissionsAnswer,
	staffRoleOf,
	WORKSHOP_CREATORS,
	WORKSHOP_MISSIONS,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { DAY, HOUR } from "./dev-mock/time";
import { EXAMPLE_MADE_MAPS, EXAMPLE_MERC } from "./dev-mock-examples";

const mode = process.env.MOCK_CREATOR ?? "maker";
const staff = staffRoleOf(process.env.MOCK_STAFF);
const ALL = "/api/renown/creators";
const OWN = `${ALL}/submissions`;
const ONE = /^\/api\/renown\/creators\/([0-9]{17})$/;
const QUEUE = "/api/renown/admin/creators";
const ANSWER = /^\/api\/renown\/admin\/creators\/([^/]+)\/answer$/;
const START = Date.now();
/** The preview picture of a real Workshop map, on Steam's own host. */
const PICTURE =
	"https://images.steamusercontent.com/ugc/397801311257806648/0A25BD36733E106B78CF9FF9EDF8EB485AF69A92/";

const { displayName, steamId: OWN_ID } = EXAMPLE_MERC;

function sent(
	merc: { name: string; steamId: string },
	item: { title: string; workshopId: string },
	agoMs: number,
	answer?: { reason: string; status: ApplicationStatus }
): StaffSubmission {
	return {
		...item,
		answeredAt: answer ? new Date(START - agoMs + 4 * HOUR).toISOString() : null,
		answeredBy: answer ? "Example Admin" : null,
		face: null,
		id: `${item.workshopId}-1`,
		image: PICTURE,
		mayAnswer: false,
		missions: null,
		name: merc.name,
		reason: answer?.reason ?? "",
		sentAt: new Date(START - agoMs).toISOString(),
		status: answer?.status ?? "open",
		steamId: merc.steamId,
	};
}

const self = { name: displayName, steamId: OWN_ID };
let list: StaffSubmission[] = [
	sent(
		{ name: "Example Engineer", steamId: "76561198000001004" },
		{ title: "Example Harbour", workshopId: "1000000001" },
		26 * HOUR
	),
	sent(
		{ name: "Example Scout", steamId: "76561198000001005" },
		{ title: "Example Quarry", workshopId: "1000000002" },
		12 * DAY,
		{ reason: "The bomb gets stuck at the second gate.", status: "declined" }
	),
	...(mode === "none"
		? []
		: [
				sent(
					self,
					{ title: "Example Foundry", workshopId: "1000000003" },
					20 * DAY,
					{ reason: "Good work.", status: "accepted" }
				),
			]),
	...(mode === "pending"
		? [
				sent(
					self,
					{ title: "Example Lighthouse", workshopId: "1000000004" },
					6 * HOUR
				),
			]
		: []),
	...(mode === "declined"
		? [
				sent(
					self,
					{ title: "Example Lighthouse", workshopId: "1000000004" },
					3 * DAY,
					{ reason: "Robots cannot reach the hatch.", status: "declined" }
				),
			]
		: []),
];

const waits = () => list.filter((entry) => entry.status === "open");
export const mockSubmissionsWaiting = () => waits().length;

function creatorOf(steamId: string): CreatorView | null {
	const items = list
		.filter(
			(entry) => entry.steamId === steamId && entry.status === "accepted"
		)
		.map(({ image, title, workshopId }) => ({ image, title, workshopId }));
	const known = findWorkshopCreator(steamId);
	const made = steamId === OWN_ID && mode !== "none" ? EXAMPLE_MADE_MAPS : [];
	const maps = known ? known.maps.map((map) => map.id) : [...made];
	const missions = known
		? known.missions
		: WORKSHOP_MISSIONS.filter((mission) => maps.includes(mission.mapId));
	return items.length + maps.length + missions.length > 0
		? {
				avatar: null,
				items,
				maps,
				missions: missions.map((mission) => mission.popfile),
				name:
					known?.name ??
					list.find((entry) => entry.steamId === steamId)?.name ??
					displayName,
				steamId,
			}
		: null;
}

function everybody(): CreatorsAnswer {
	const ids = new Set([
		OWN_ID,
		...WORKSHOP_CREATORS.map((creator) => creator.steamId),
		...list.map((entry) => entry.steamId),
	]);
	return {
		creators: [...ids]
			.flatMap((steamId) => creatorOf(steamId) ?? [])
			.map((creator) => ({
				...creator,
				items: creator.items.length,
				maps: creator.maps.length,
				missions: creator.missions.length,
			})),
	};
}

const ownAnswer = (): SubmissionsAnswer => ({
	steamId: OWN_ID,
	submissions: list
		.filter((entry) => entry.steamId === OWN_ID)
		.sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
});

async function sendOwn(request: Request): Promise<MockAnswer> {
	const input = parseSubmissionInput(await readJsonBody(request));
	if (!input) {
		return refuse("Paste the address of your item on the Steam Workshop", 400);
	}
	if (waits().some((entry) => entry.workshopId === input.workshopId)) {
		return refuse("This item waits for an answer already", 409);
	}
	const next = sent(
		self,
		{ title: "Example Workshop map", workshopId: input.workshopId },
		0
	);
	list = [
		...list,
		{
			...next,
			id: `${input.workshopId}-${list.length + 1}`,
			missions: input.missions,
			sentAt: new Date().toISOString(),
		},
	];
	return { body: ownAnswer(), status: 201 };
}

const mayAnswer = (entry: StaffSubmission) =>
	entry.status === "open" &&
	entry.steamId !== OWN_ID &&
	mayOpen(staff, "creators");

function queue(params: URLSearchParams): StaffSubmissionsAnswer {
	const rows =
		params.get("show") === "answered"
			? list
					.filter((entry) => entry.status !== "open")
					.sort((a, b) =>
						(b.answeredAt ?? "").localeCompare(a.answeredAt ?? "")
					)
			: waits().sort((a, b) => a.sentAt.localeCompare(b.sentAt));
	return {
		more: false,
		next: null,
		submissions: rows.map((entry) => ({
			...entry,
			mayAnswer: mayAnswer(entry),
		})),
		waiting: mockSubmissionsWaiting(),
	};
}

async function answerOne(request: Request, id: string): Promise<MockAnswer> {
	const entry = list.find((each) => each.id === id);
	if (!(entry && mayAnswer(entry))) {
		return refuse("This item already has an answer", 409);
	}
	const { accept, reason } = await readJsonBody(request);
	const submission: StaffSubmission = {
		...entry,
		answeredAt: new Date().toISOString(),
		answeredBy: displayName,
		mayAnswer: false,
		reason: typeof reason === "string" ? reason : "",
		status: accept === true ? "accepted" : "declined",
	};
	list = list.map((each) => (each.id === id ? submission : each));
	return ok({ submission });
}

export function handleMockCreators(
	request: Request,
	signedIn: boolean
): MockAnswer | Promise<MockAnswer> | null {
	const { pathname, searchParams } = new URL(request.url);
	const post = request.method === "POST";
	if (pathname === ALL) {
		return ok(everybody());
	}
	if (pathname === OWN) {
		if (!signedIn) {
			return refuse("Sign in required", 401);
		}
		return post ? sendOwn(request) : ok(ownAnswer());
	}
	const steamId = ONE.exec(pathname)?.[1];
	if (steamId) {
		return ok({ creator: creatorOf(steamId) });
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
	const id = ANSWER.exec(pathname)?.[1];
	return id && post ? answerOne(request, decodeURIComponent(id)) : null;
}
