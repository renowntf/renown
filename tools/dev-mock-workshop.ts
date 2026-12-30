// The Mission workshop's own missions in the mock API (see dev-mock-api.ts,
// game-data player-mission.ts). EXAMPLE DATA ONLY, so the list and the editor
// can be previewed without the database. A save lasts until the mock stops.
//
//   GET    /api/renown/mission-maker            the example merc's missions
//   GET    /api/renown/mission-maker/:id        one of them
//   PUT    /api/renown/mission-maker/:id        { mission, revision } saves it
//   DELETE /api/renown/mission-maker/:id        deletes it
//   POST   /api/renown/mission-maker/:id/share  { revision } shares it
//   DELETE /api/renown/mission-maker/:id/share  takes its page away

import {
	newPlayerMission,
	newPlayerMissionSquad,
	type OwnPlayerMission,
	type OwnPlayerMissionsAnswer,
	playerMissionMissing,
	readPlayerMission,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { DAY, HOUR } from "./dev-mock/time";

const MAKER = "/api/renown/mission-maker";
const ROUTE = /^\/api\/renown\/mission-maker(?:\/([a-z0-9]{12})(\/share)?)?$/;

const now = () => new Date().toISOString();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const wave = (currency: number, ...robots: string[]) => ({
	currency,
	squads: robots.map(newPlayerMissionSquad),
});

const EXAMPLES: OwnPlayerMission[] = [
	{
		id: "examplemiss1",
		mission: {
			...newPlayerMission(),
			description: "Three short waves, then a Tank with giants behind it.",
			startingCurrency: 600,
			title: "Example Decoy Rush",
			waves: [
				wave(400, "scout", "soldier"),
				wave(500, "pyro", "demoman", "giant-soldier"),
				wave(600, "heavy", "uber-medic", "giant-pyro"),
				wave(800, "tank", "giant-heavy", "sniper"),
			],
		},
		revision: 7,
		shared: { at: ago(DAY), current: true },
		takenDown: null,
		updatedAt: ago(DAY),
	},
	{
		id: "examplemiss2",
		mission: {
			...newPlayerMission("mvm_coaltown"),
			title: "Example Coal Town Draft",
			waves: [wave(400, "scout", "demoknight")],
		},
		revision: 2,
		shared: null,
		takenDown: null,
		updatedAt: ago(2 * HOUR),
	},
];

const missions = new Map(EXAMPLES.map((own) => [own.id, own]));

function keep(own: OwnPlayerMission): MockAnswer {
	missions.set(own.id, own);
	return ok(own);
}

async function save(id: string, request: Request): Promise<MockAnswer> {
	const body = await readJsonBody(request);
	const read = readPlayerMission(body.mission);
	if ("problem" in read) {
		return refuse(read.problem, 400);
	}
	const before = missions.get(id);
	if ((before?.revision ?? 0) !== body.revision) {
		return refuse("This mission was changed somewhere else.", 409);
	}
	return keep({
		id,
		mission: read.value,
		revision: (before?.revision ?? 0) + 1,
		shared: before?.shared ? { ...before.shared, current: false } : null,
		takenDown: null,
		updatedAt: now(),
	});
}

function share(own: OwnPlayerMission, method: string): MockAnswer {
	if (method === "DELETE") {
		return keep({ ...own, shared: null });
	}
	const missing = playerMissionMissing(own.mission);
	return missing.length > 0
		? refuse(missing.join(" "), 422)
		: keep({ ...own, shared: { at: now(), current: true } });
}

export function handleMockWorkshop(
	request: Request,
	signedIn: boolean
): MockAnswer | Promise<MockAnswer> | null {
	const { pathname } = new URL(request.url);
	const match = ROUTE.exec(pathname);
	if (!match) {
		return null;
	}
	if (!signedIn) {
		return refuse("Sign in first", 401);
	}
	if (pathname === MAKER) {
		return ok({
			missions: [...missions.values()],
		} satisfies OwnPlayerMissionsAnswer);
	}
	const [, id = "", sharing] = match;
	if (request.method === "PUT") {
		return save(id, request);
	}
	const own = missions.get(id);
	if (!own) {
		return refuse("There is no such mission", 404);
	}
	if (sharing) {
		return share(own, request.method);
	}
	if (request.method === "DELETE") {
		missions.delete(id);
		return ok({ deleted: true });
	}
	return ok(own);
}
