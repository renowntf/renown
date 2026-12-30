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
//   GET    /api/renown/player-missions/:id      a shared one, for everyone
//   GET    /api/renown/player-missions/:id/play what its start button shows
//   POST   /api/renown/player-missions/:id/play starts it on a made up server,
//                                               which is ready 8 seconds later
//   DELETE /api/renown/player-missions/:id/play stops it
//
//   MOCK_MISSION=free     (default) a server is free and the merc is alone
//   MOCK_MISSION=party    the same, for the leader of a party of three
//   MOCK_MISSION=member   somebody else leads the party
//   MOCK_MISSION=full     no server is free
//   MOCK_MISSION=closed   answer 404, as an API from before the start button

import {
	newPlayerMission,
	newPlayerMissionSquad,
	type OwnPlayerMission,
	type OwnPlayerMissionsAnswer,
	type PlayerMissionPlayAnswer,
	type PlayerMissionRun,
	playerMissionMissing,
	readPlayerMission,
	type SharedPlayerMission,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { DAY, HOUR } from "./dev-mock/time";
import { EXAMPLE_MERC } from "./dev-mock-examples";

const MAKER = "/api/renown/mission-maker";
const SHARED = /^\/api\/renown\/player-missions\/([a-z0-9]{12})(\/play)?$/;
const READY_AFTER_MS = 8000;
const mode = process.env.MOCK_MISSION ?? "free";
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

/** The one run of the mock: which mission, since when, and why it is over. */
let run: { at: number; ended: string | null; id: string } | null = null;

function playAnswer(): PlayerMissionPlayAnswer {
	const going = run !== null && run.ended === null;
	const ready = going && run !== null && Date.now() - run.at > READY_AFTER_MS;
	let state: PlayerMissionRun["state"] = "ended";
	if (going) {
		state = ready ? "ready" : "starting";
	}
	let blocked: string | null = null;
	if (going) {
		blocked = "Your party has a mission on a server already.";
	} else if (mode === "member") {
		blocked = "Only your party's leader can start it.";
	}
	return {
		blocked,
		free: !going && mode !== "full",
		party: mode === "party" || mode === "member" ? 3 : 1,
		run: run && {
			canStop: going,
			connectAddress: ready ? "missions.example.test:27015" : null,
			ended: run.ended,
			missionId: run.id,
			server: "Example Missions 03",
			startedAt: new Date(run.at).toISOString(),
			state,
		},
	};
}

function play(id: string, method: string, signedIn: boolean): MockAnswer {
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	if (!signedIn) {
		return refuse("Sign in first", 401);
	}
	const { blocked, free } = playAnswer();
	const going = run !== null && run.ended === null;
	if (method === "POST" && !going) {
		if (blocked || !free) {
			return refuse(blocked ?? "No server is free right now.", 409);
		}
		run = { at: Date.now(), ended: null, id };
	}
	if (method === "DELETE" && run) {
		run.ended ??= "The party's leader stopped it.";
	}
	return ok(playAnswer());
}

/** A shared mission's page, and its start button. */
function sharedPage(
	id: string,
	request: Request,
	signedIn: boolean
): MockAnswer {
	const own = missions.get(id);
	if (!own?.shared) {
		return refuse("There is no such mission", 404);
	}
	if (new URL(request.url).pathname.endsWith("/play")) {
		return play(id, request.method, signedIn);
	}
	return ok({
		id,
		maker: { name: EXAMPLE_MERC.displayName, steamId: EXAMPLE_MERC.steamId },
		mission: own.mission,
		sharedAt: own.shared.at,
	} satisfies SharedPlayerMission);
}

export function handleMockWorkshop(
	request: Request,
	signedIn: boolean
): MockAnswer | Promise<MockAnswer> | null {
	const { pathname } = new URL(request.url);
	const shared = SHARED.exec(pathname);
	if (shared) {
		return sharedPage(shared[1] ?? "", request, signedIn);
	}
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
