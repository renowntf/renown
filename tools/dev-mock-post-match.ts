// After a run in the mock API (see dev-mock-api.ts): GET and every POST of
// /api/renown/post-match, as apps/server/src/routes/post-match.ts answers
// them, from a scripted state machine on the clock. Example data only, kept
// in memory; the script starts at the first request and again 15 minutes
// after the run ended.
//
//   MOCK_POST_MATCH=solo      (default) your run ended, auto-queue on: a 10 s
//                             countdown, Cancel, then Queue again
//   MOCK_POST_MATCH=party     you are in Example Heavy's party; his
//                             auto-queue counts down for the party, you
//                             cannot stop it
//   MOCK_POST_MATCH=rematch   Continue with this lobby: four mercs, Example
//                             Heavy readies after 4 s, Example Medic stayed
//                             on the server, Example Engie leaves after 25 s
//   MOCK_POST_MATCH=squad     Continue with this lobby: four mercs, the other
//                             three ready within 9 s, so your Ready queues
//                             the whole squad
//   MOCK_POST_MATCH=split     eight mercs, the other seven ready within 6 s:
//                             the party of six is full and you go alone
//   MOCK_POST_MATCH=closed    the servers are closed: the countdown fails
//   MOCK_POST_MATCH=unlinked  no Steam account: every call answers 409
//                             STEAM_REQUIRED
//
// Without MOCK_POST_MATCH the run ended and auto-queue is as the settings
// say (off): Queue again shows.
//
//   MOCK_RUN_ID=example       the run that ended, for its end screen on
//                             /match?runId=example

import type {
	PostMatchRematch,
	PostMatchRequeue,
	PostMatchState,
} from "../packages/game-data/src/index";
import {
	AUTO_QUEUE_COUNTDOWN_SECONDS,
	POST_MATCH_WINDOW_MINUTES,
	REMATCH_READY_SECONDS,
	SERVERS_CLOSED,
	SERVERS_CLOSED_CODE,
	STEAM_REQUIRED_STATUS,
	steamRequiredBody,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { EXAMPLE_MERC } from "./dev-mock-examples";
import { mockAutoQueue, setMockAutoQueue } from "./dev-mock-matchmaking";

const SCENARIOS = [
	"solo",
	"party",
	"rematch",
	"squad",
	"split",
	"closed",
	"unlinked",
];
const asked = process.env.MOCK_POST_MATCH;
const scenario = SCENARIOS.includes(asked ?? "") ? asked : "solo";
const BASE = "/api/renown/post-match";
const COUNTDOWN_MS = AUTO_QUEUE_COUNTDOWN_SECONDS * 1000;
const WINDOW_MS = POST_MATCH_WINDOW_MINUTES * 60_000;
const SEATS = 6;

/** EXAMPLE DATA: one merc of the lobby and when the script readies them. */
interface Member {
	displayName: string;
	leader: boolean;
	leftAt: number | null;
	readyAt: number | null;
	stayed: boolean;
	steamId: string;
}

interface Requeue {
	dueAt: number;
	message: string | null;
	state: PostMatchRequeue["state"];
}

interface Script {
	endedAt: number;
	formedAt: number | null;
	group: Member[] | null;
	outcome: string | null;
	queued: boolean;
	requeue: Requeue | null;
}

const EXAMPLE_LOBBY = [
	"Example Heavy",
	"Example Medic",
	"Example Engie",
	"Example Scout",
	"Example Demo",
	"Example Pyro",
	"Example Sniper",
];

function member(index: number, readyAt: number | null): Member {
	return {
		displayName: EXAMPLE_LOBBY[index] ?? `Example Merc ${index}`,
		leader: false,
		leftAt: null,
		readyAt,
		stayed: false,
		steamId: `7656119800000001${index + 1}`,
	};
}

function you(): Member {
	return { ...member(0, null), ...EXAMPLE_MERC, leader: false };
}

/** The script from the end of the run at `now`. */
function start(now: number): Script {
	if (asked !== undefined && scenario !== "unlinked") {
		setMockAutoQueue(true);
	}
	const countdown: Requeue | null = mockAutoQueue()
		? { dueAt: now + COUNTDOWN_MS, message: null, state: "pending" }
		: null;
	let group: Member[] | null = null;
	if (scenario === "rematch") {
		const heavy = { ...member(0, now + 4000), leader: true };
		const medic = { ...member(1, null), stayed: true };
		const engie = { ...member(2, null), leftAt: now + 25_000 };
		group = [you(), heavy, medic, engie];
	}
	if (scenario === "squad") {
		const heavy = { ...member(0, now + 3000), leader: true };
		group = [you(), heavy, member(1, now + 6000), member(2, now + 9000)];
	}
	if (scenario === "split") {
		group = [
			you(),
			...EXAMPLE_LOBBY.map((_, index) =>
				member(index, now + 800 * (index + 1))
			),
		];
	}
	return {
		endedAt: now,
		formedAt: null,
		group,
		outcome: null,
		queued: false,
		requeue: countdown,
	};
}

let script = start(Date.now());
let asleep = true;

const isYou = (entry: Member) => entry.steamId === EXAMPLE_MERC.steamId;
const left = (entry: Member, now: number) =>
	entry.leftAt !== null && entry.leftAt <= now;
const ready = (entry: Member, now: number) =>
	!left(entry, now) && entry.readyAt !== null && entry.readyAt <= now;

/** The lobby ends: the ready mercs leave as one party, up to six. */
function form(now: number): void {
	const group = script.group ?? [];
	const readies = group
		.filter((entry) => ready(entry, now) && !entry.stayed)
		.sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0));
	const party = readies.slice(0, SEATS);
	const mine = group.find(isYou);
	script.formedAt = now;
	if (mine?.stayed) {
		script.outcome = "Stayed on the server with the crew";
	} else if (mine && left(mine, now)) {
		script.outcome = "You left the lobby";
	} else if (party.some(isYou) && party.length > 1) {
		script.outcome = `Lobby queued, ${party.length} mercs`;
		script.queued = true;
	} else if (readies.some(isYou)) {
		script.outcome =
			readies.length > SEATS
				? "The lobby was full, you are queued on your own"
				: "You are queued on your own";
		script.queued = true;
	} else {
		script.outcome =
			readies.length > 0
				? "The lobby went on without you"
				: "Nobody readied up";
		// Not ready: auto-queue takes over, if on.
		if (mockAutoQueue() && !script.queued) {
			script.requeue = {
				dueAt: now + COUNTDOWN_MS,
				message: null,
				state: "pending",
			};
		}
	}
	if (script.queued && script.requeue?.state === "pending") {
		script.requeue = { ...script.requeue, state: "cancelled" };
	}
}

/** Moves the script on to `now`. */
function tick(now: number): void {
	if (now - script.endedAt > WINDOW_MS) {
		script = start(now);
	}
	const requeue = script.requeue;
	if (requeue?.state === "pending" && requeue.dueAt <= now) {
		if (scenario === "closed") {
			script.requeue = { ...requeue, message: SERVERS_CLOSED, state: "failed" };
		} else {
			script.requeue = { ...requeue, message: null, state: "queued" };
			script.queued = true;
		}
	}
	const group = script.group;
	if (group && script.formedAt === null) {
		const active = group.filter((entry) => !left(entry, now));
		const byHand = active.some((entry) => ready(entry, now) && !entry.stayed);
		const allIn = active.every((entry) => entry.stayed || ready(entry, now));
		const endsAt = script.endedAt + REMATCH_READY_SECONDS * 1000;
		if (now >= endsAt || active.length === 0 || (allIn && byHand)) {
			form(now);
		}
	}
}

function rematchOf(now: number): PostMatchRematch | null {
	const group = script.group;
	if (!group) {
		return null;
	}
	const members = group.map((entry) => ({
		displayName: entry.displayName,
		image: null,
		leader: entry.leader,
		left: left(entry, now),
		ready: (entry.stayed || ready(entry, now)) && !left(entry, now),
		stayed: entry.stayed,
		steamId: entry.steamId,
		you: isYou(entry),
	}));
	const open = script.formedAt === null;
	return {
		endsAt: new Date(
			script.endedAt + REMATCH_READY_SECONDS * 1000
		).toISOString(),
		id: `mock-server:mock-run-${script.endedAt}`,
		members,
		outcome: open ? null : script.outcome,
		playlistId: "missions",
		ready: members.filter((entry) => entry.ready).length,
		state: open ? "open" : script.queued ? "formed" : "closed",
		total: members.filter((entry) => !entry.left).length,
	};
}

function requeueOf(): PostMatchRequeue | null {
	const requeue = script.requeue;
	if (!requeue) {
		return null;
	}
	const party = scenario === "party";
	return {
		canCancel: !party && requeue.state === "pending",
		dueAt: new Date(requeue.dueAt).toISOString(),
		message: requeue.message,
		party: party
			? { leaderName: "Example Heavy", size: 3, youLead: false }
			: null,
		playlistId: "missions",
		state: requeue.state,
	};
}

function stateOf(now: number): PostMatchState {
	tick(now);
	const requeue = requeueOf();
	const serversOpen = scenario !== "closed";
	const reason = script.queued
		? "You are in the queue"
		: !serversOpen
			? SERVERS_CLOSED
			: requeue?.state === "pending"
				? "The countdown queues you"
				: scenario === "party"
					? "Example Heavy leads the party and queues it"
					: null;
	return {
		autoQueue: mockAutoQueue(),
		generatedAt: new Date(now).toISOString(),
		queueAgain: { available: reason === null, playlistId: "missions", reason },
		queued: script.queued,
		rematch: rematchOf(now),
		requeue,
		run: {
			endedAt: new Date(script.endedAt).toISOString(),
			playlistId: "missions",
			runId: process.env.MOCK_RUN_ID ?? `mock-run-${script.endedAt}`,
		},
		serversOpen,
	};
}

const conflict = (error: string): MockAnswer => refuse(error, 409);

/** Ready or Leave outside an open lobby, as post-match-lobby.ts refuses. */
function refuseLobby(mine: Member | undefined, now: number): MockAnswer {
	if (!mine) {
		return refuse("You are not in a lobby after a run", 404);
	}
	return conflict(
		left(mine, now) ? "You left this lobby" : "The lobby has closed"
	);
}

/** One POST action, or its refusal. */
function act(name: string, body: Record<string, unknown>, now: number) {
	tick(now);
	const mine = script.group?.find(isYou);
	const open = script.formedAt === null;
	switch (name) {
		case "auto-queue": {
			const on = body.on;
			if (typeof on !== "boolean" || Object.keys(body).length !== 1) {
				return refuse("Invalid post-match request", 400);
			}
			setMockAutoQueue(on);
			if (!on && script.requeue?.state === "pending") {
				script.requeue = {
					...script.requeue,
					message: "You turned auto-queue off",
					state: "cancelled",
				};
			}
			const holds = mine && open && ready(mine, now);
			if (
				on &&
				!script.queued &&
				!holds &&
				script.requeue?.state !== "pending"
			) {
				script.requeue = {
					dueAt: now + COUNTDOWN_MS,
					message: null,
					state: "pending",
				};
			}
			return null;
		}
		case "cancel":
			if (scenario === "party") {
				return refuse(
					"Only the party leader can stop the party's auto-queue. Leave the party to stay out.",
					403
				);
			}
			if (script.requeue?.state !== "pending") {
				return conflict("No auto-queue is counting down");
			}
			script.requeue = { ...script.requeue, message: null, state: "cancelled" };
			return null;
		case "queue-again":
			if (!playOpen()) {
				return {
					body: { code: SERVERS_CLOSED_CODE, error: SERVERS_CLOSED },
					status: 403,
				};
			}
			if (script.queued) {
				return conflict("You are in the queue already");
			}
			if (scenario === "party") {
				return conflict("Only the party leader can do that");
			}
			script.queued = true;
			script.requeue = { dueAt: now, message: null, state: "queued" };
			return null;
		case "ready":
			if (!playOpen()) {
				return {
					body: { code: SERVERS_CLOSED_CODE, error: SERVERS_CLOSED },
					status: 403,
				};
			}
			if (!mine || !open || left(mine, now)) {
				return refuseLobby(mine, now);
			}
			mine.readyAt = mine.readyAt ?? now;
			if (script.requeue?.state === "pending") {
				script.requeue = {
					...script.requeue,
					message: "You readied up with the lobby",
					state: "cancelled",
				};
			}
			tick(now);
			return null;
		case "leave":
			if (!mine || !open || left(mine, now)) {
				return refuseLobby(mine, now);
			}
			mine.leftAt = now;
			mine.readyAt = null;
			if (
				mockAutoQueue() &&
				!script.queued &&
				script.requeue?.state !== "pending"
			) {
				script.requeue = {
					dueAt: now + COUNTDOWN_MS,
					message: null,
					state: "pending",
				};
			}
			tick(now);
			return null;
		default:
			return refuse("Not in the mock API", 404);
	}
}

function playOpen(): boolean {
	return scenario !== "closed";
}

/** GET and POST /api/renown/post-match[/*], or null for another path. */
export async function handleMockPostMatch(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (pathname !== BASE && !pathname.startsWith(`${BASE}/`)) {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (asleep) {
		asleep = false;
		script = start(Date.now());
	}
	if (scenario === "unlinked") {
		return { body: steamRequiredBody("queue"), status: STEAM_REQUIRED_STATUS };
	}
	const now = Date.now();
	if (request.method === "GET" && pathname === BASE) {
		return ok(stateOf(now));
	}
	if (request.method !== "POST" || pathname === BASE) {
		return refuse("Not in the mock API", 404);
	}
	const body = await readJsonBody(request);
	const refusal = act(pathname.slice(BASE.length + 1), body, now);
	return refusal ?? ok(stateOf(now));
}
