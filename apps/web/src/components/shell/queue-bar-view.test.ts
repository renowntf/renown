import { describe, expect, test } from "bun:test";
import type { LiveMatch, PartyQueue, QueueTicket } from "@renown/game-data";

import { type QueueBarInput, queueBarView } from "./queue-bar-view";

const JOINED = Date.parse("2026-12-11T08:00:00.000Z");
const AT = new Date(JOINED).toISOString();
const later = (seconds: number) => JOINED + seconds * 1000;

const partyQueue = (over: Partial<PartyQueue> = {}): PartyQueue => ({
	entryIds: ["e1"],
	etaSeconds: null,
	joinedAt: AT,
	match: null,
	position: 2,
	stage: "searching",
	...over,
});

const partyMatch = {
	connectAddress: "203.0.113.5:27015",
	entryId: "e1",
	expiresAt: new Date(later(150)).toISOString(),
	label: "Frankfurt 1",
	serverId: "s1",
};

const ticket = (over: Partial<QueueTicket> = {}): QueueTicket => ({
	etaSeconds: null,
	joinedAt: AT,
	match: null,
	mercs: ["Scout"],
	playlistId: "rift" as QueueTicket["playlistId"],
	position: 1,
	stage: "searching",
	...over,
});

const live = (over: Partial<LiveMatch> = {}): LiveMatch =>
	({
		missionTitle: "Bloodfall",
		phase: "wave",
		players: [],
		serverLabel: "Frankfurt 1",
		wave: 3,
		waves: 6,
		...over,
	}) as LiveMatch;

const input = (over: Partial<QueueBarInput> = {}): QueueBarInput => ({
	live: null,
	liveMapLabel: null,
	missionTitle: null,
	now: later(84),
	party: null,
	partyAt: null,
	ticket: null,
	ticketPlaylist: null,
	...over,
});

describe("queueBarView", () => {
	test("shows nothing when the player is in no queue and no match", () => {
		expect(queueBarView(input())).toBeNull();
	});

	test("a searching party shows its time in the queue and its place", () => {
		const view = queueBarView(input({ party: partyQueue() }));
		expect(view).toMatchObject({
			cancel: "party",
			clock: "1:24",
			detail: "Place 2 in line",
			go: "Back to Play",
			title: "Searching",
			tone: "wait",
		});
		// The clock stays out of what a screen reader hears.
		expect(view?.spoken).not.toContain("1:24");
	});

	test("only a party's leader stops the queue for everyone", () => {
		const own = queueBarView(input({ party: partyQueue() }));
		expect(own?.cancelLabel).toBe("Leave queue");
		const lead = queueBarView(input({ party: partyQueue(), partyLead: true }));
		expect(lead?.cancelLabel).toBe("Stop queue");
	});

	test("a starting server counts down from the party answer", () => {
		const view = queueBarView(
			input({
				now: later(30),
				party: partyQueue({ etaSeconds: 90, stage: "starting" }),
				partyAt: AT,
			})
		);
		expect(view).toMatchObject({
			// The queue clock keeps running while the server starts (#106).
			clock: "0:30",
			clockLabel: "in the queue",
			detail: "Up in about 1:00",
			title: "Starting a server",
		});
	});

	test("preparing reads as joining the found mission", () => {
		const view = queueBarView(
			input({
				missionTitle: "Bloodfall",
				party: partyQueue({ match: partyMatch, stage: "preparing" }),
			})
		);
		expect(view).toMatchObject({
			clock: "1:24",
			detail: "Bloodfall, your slots are held",
			spoken: "Joining Bloodfall",
			title: "Joining",
			tone: "found",
		});
	});

	test("a found match shows the time left to join and sends to Play", () => {
		const view = queueBarView(
			input({
				missionTitle: "Bloodfall",
				now: later(105),
				party: partyQueue({ match: partyMatch, stage: "ready" }),
			})
		);
		expect(view).toMatchObject({
			clock: "0:45",
			detail: "Bloodfall, press Join Now on Play",
			go: "Join on Play",
			title: "Match ready",
		});
	});

	test("the lobby ticket shows its playlist, and Cancel leaves it", () => {
		const view = queueBarView(
			input({ ticket: ticket(), ticketPlaylist: "Rift Run" })
		);
		expect(view).toMatchObject({
			cancel: "ticket",
			clock: "1:24",
			detail: "Rift Run, place 1 in line",
			title: "Searching",
		});
	});

	test("a ready ticket with no slot still reads as searching", () => {
		const view = queueBarView(input({ ticket: ticket({ stage: "ready" }) }));
		expect(view?.title).toBe("Searching");
	});

	test("a held ticket slot names the server", () => {
		const view = queueBarView(
			input({
				now: later(120),
				ticket: ticket({
					match: {
						connectAddress: "203.0.113.5:27015",
						expiresAt: new Date(later(150)).toISOString(),
						label: "Frankfurt 1",
						serverId: "s1",
					},
					stage: "ready",
				}),
			})
		);
		expect(view).toMatchObject({
			clock: "0:30",
			detail: "Your slot is held, press Join on Play",
			title: "Match ready",
		});
	});

	test("a match on names the mission, the map and the wave", () => {
		const view = queueBarView(
			input({ live: live(), liveMapLabel: "Mannhattan" })
		);
		expect(view).toMatchObject({
			cancel: null,
			detail: "Bloodfall on Mannhattan, wave 3 of 6",
			go: "Live match",
			title: "In match",
			tone: "live",
		});
	});

	test("a match with no mission names its map once", () => {
		const view = queueBarView(
			input({ live: live({ missionTitle: "" }), liveMapLabel: "Mannworks" })
		);
		expect(view).toMatchObject({
			detail: "Mannworks, wave 3 of 6",
			spoken: "In match: Mannworks",
		});
	});

	test("a merc still on the team screen reads that first", () => {
		const you = (fields: object) =>
			live({
				phase: "setup",
				players: [{ classId: null, isYou: true, ...fields }],
			} as unknown as Partial<LiveMatch>);
		const detail = (match: LiveMatch) =>
			queueBarView(input({ live: match, liveMapLabel: "Mannhattan" }))?.detail;
		expect(detail(you({ team: "none" }))).toBe(
			"Choosing a team, Bloodfall on Mannhattan"
		);
		expect(detail(you({ team: "spectator" }))).toBe(
			"Spectating, Bloodfall on Mannhattan"
		);
		expect(detail(you({ classId: "pyro", team: "merc" }))).toBe(
			"Bloodfall on Mannhattan, setting up"
		);
	});

	test("the match comes before the queue", () => {
		const view = queueBarView(input({ live: live(), party: partyQueue() }));
		expect(view?.tone).toBe("live");
	});

	test("a Gauntlet shows its wave, with no server name", () => {
		const view = queueBarView(
			input({
				live: live({
					mode: "expedition",
					playlistId: "gauntlet",
					wave: 5,
					waves: null,
				}),
			})
		);
		expect(view?.detail).toBe("Bloodfall, wave 5");
	});

	test("endless survival says so, with no wave", () => {
		const view = queueBarView(
			input({
				live: live({
					mode: "expedition",
					playlistId: "expeditions",
					waves: null,
				}),
			})
		);
		expect(view?.detail).toBe("Bloodfall, endless survival");
	});

	test("a finished match says how it ended", () => {
		expect(queueBarView(input({ live: live({ phase: "won" }) }))?.title).toBe(
			"Mission won"
		);
		expect(queueBarView(input({ live: live({ phase: "lost" }) }))?.title).toBe(
			"Mission lost"
		);
	});
});
