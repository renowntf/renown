import { describe, expect, test } from "bun:test";
import type { LobbyPlaylist, LobbyState, QueueTicket } from "@renown/game-data";

import {
	etaWords,
	formatSlotClock,
	parseLobby,
	parseQueueStatus,
	type QueueViewInput,
	queueView,
	waitingLine,
} from "./queue-view";

const NOW = Date.parse("2026-11-28T12:00:00.000Z");

function lobbyWith(entry: Partial<LobbyPlaylist>): LobbyState {
	return {
		generatedAt: new Date(NOW).toISOString(),
		playlists: [
			{
				etaSeconds: null,
				fleet: "idle",
				openSlots: 0,
				playlistId: "missions",
				queued: 0,
				servers: 0,
				...entry,
			},
		],
	};
}

function ticketWith(fields: Partial<QueueTicket>): QueueTicket {
	return {
		etaSeconds: null,
		joinedAt: new Date(NOW - 30_000).toISOString(),
		match: null,
		mercs: ["Example Merc"],
		playlistId: "missions",
		position: 1,
		stage: "searching",
		...fields,
	};
}

function input(fields: Partial<QueueViewInput>): QueueViewInput {
	return {
		authenticated: true,
		hasJoinableServer: false,
		lobby: lobbyWith({}),
		now: NOW,
		otherPlaylistLabel: null,
		playlistId: "missions",
		playlistLabel: "Missions",
		ticket: null,
		...fields,
	};
}

describe("queueView with a ticket on this playlist", () => {
	test("ready holds a slot and counts down", () => {
		const view = queueView(
			input({
				ticket: ticketWith({
					match: {
						connectAddress: "203.0.113.20:27015",
						expiresAt: new Date(NOW + 95_000).toISOString(),
						label: "Missions | Chicago",
						serverId: "missions-chicago",
					},
					stage: "ready",
				}),
			})
		);
		expect(view.state).toBe("ready");
		expect(view.buttonLabel).toBe("Join");
		expect(view.headline).toBe("Slot held for 1:35");
		expect(view.secondsLeft).toBe(95);
		expect(view.connectAddress).toBe("203.0.113.20:27015");
		expect(view.detail).toBe(
			'Nothing opened? Start Steam, or type "connect 203.0.113.20:27015" in the TF2 console.'
		);
		expect(view.secondaryLabel).toBe("Leave queue");
	});

	test("ready past its time shows 0:00", () => {
		const view = queueView(
			input({
				ticket: ticketWith({
					match: {
						connectAddress: "203.0.113.20:27015",
						expiresAt: new Date(NOW - 5000).toISOString(),
						label: "Missions | Chicago",
						serverId: "missions-chicago",
					},
					stage: "ready",
				}),
			})
		);
		expect(view.secondsLeft).toBe(0);
		expect(view.headline).toBe("Slot held for 0:00");
		// What a screen reader hears has no clock in it, so it is said once.
		expect(view.announce).toBe("Your slot is held. Press Join to open TF2.");
	});

	test("searching shows the place and the names", () => {
		const view = queueView(
			input({
				ticket: ticketWith({
					mercs: ["Heavy", "Medic", "Scout"],
					position: 3,
				}),
			})
		);
		expect(view.state).toBe("searching");
		expect(view.buttonLabel).toBe("In queue");
		expect(view.headline).toBe("Waiting for a slot, place 3");
		expect(view.announce).toBe(view.headline);
		expect(view.detail).toBe("3 mercs are waiting: Heavy, Medic, Scout.");
		expect(view.secondaryLabel).toBe("Leave queue");
	});

	test("starting rounds the wait up to minutes", () => {
		const at = (etaSeconds: number | null) =>
			queueView(
				input({ ticket: ticketWith({ etaSeconds, stage: "starting" }) })
			).headline;
		expect(at(150)).toBe("Starting a server, about 3 min");
		expect(at(60)).toBe("Starting a server, about 1 min");
		expect(at(45)).toBe("Starting a server, under a minute");
		expect(at(0)).toBe("Starting a server, almost ready");
		expect(at(null)).toBe("Starting a server, almost ready");
		expect(
			queueView(input({ ticket: ticketWith({ stage: "starting" }) })).state
		).toBe("starting");
	});

	test("a ticket wins over an open server", () => {
		const view = queueView(
			input({ hasJoinableServer: true, ticket: ticketWith({}) })
		);
		expect(view.state).toBe("searching");
	});
});

describe("queueView with a ticket on another playlist", () => {
	test("offers to move the ticket here", () => {
		const view = queueView(
			input({
				otherPlaylistLabel: "Blitz",
				playlistId: "missions",
				ticket: ticketWith({ playlistId: "blitz" }),
			})
		);
		expect(view.state).toBe("elsewhere");
		expect(view.headline).toBe("In the Blitz queue");
		expect(view.secondaryLabel).toBe("Queue for Missions instead");
		expect(view.connectAddress).toBeNull();
	});
});

describe("queueView without a ticket", () => {
	test("an open server keeps the direct Play", () => {
		expect(queueView(input({ hasJoinableServer: true })).state).toBe("none");
	});

	test("no lobby keeps the screen as it was", () => {
		expect(queueView(input({ lobby: null })).state).toBe("none");
	});

	test("a playlist that cannot queue keeps the screen as it was", () => {
		const view = queueView(input({ lobby: lobbyWith({ fleet: "off" }) }));
		expect(view.state).toBe("none");
	});

	test("a playlist missing from the lobby keeps the screen as it was", () => {
		const view = queueView(input({ playlistId: "elite" }));
		expect(view.state).toBe("none");
	});

	test("idle fleet with no servers", () => {
		const view = queueView(input({}));
		expect(view.state).toBe("find");
		expect(view.buttonLabel).toBe("Play");
		expect(view.headline).toBe("Find a match");
		expect(view.signIn).toBe(false);
		expect(view.detail).toBe(
			"No server is up. Press Play and one starts for you. That takes a few minutes."
		);
	});

	test("fleet starting", () => {
		const view = queueView(input({ lobby: lobbyWith({ fleet: "starting" }) }));
		expect(view.detail).toBe(
			"A server is starting. Press Play to take a slot on it."
		);
	});

	test("servers up but full", () => {
		const view = queueView(
			input({ lobby: lobbyWith({ fleet: "off", servers: 2 }) })
		);
		expect(view.state).toBe("find");
		expect(view.detail).toBe(
			"Every server is full. Press Play to wait for the next open slot."
		);
	});

	test("every server of the pool busy elsewhere", () => {
		const view = queueView(
			input({ lobby: lobbyWith({ fleet: "off", pool: 2, servers: 0 }) })
		);
		expect(view.state).toBe("find");
		expect(view.buttonLabel).toBe("Play");
		expect(view.detail).toBe(
			"Every server is mid-run. Press Play to take the first one that frees up."
		);
	});

	test("an older API without the pool keeps the screen as it was", () => {
		const view = queueView(
			input({ lobby: lobbyWith({ fleet: "off", servers: 0 }) })
		);
		expect(view.state).toBe("none");
	});

	test("fleet busy", () => {
		const view = queueView(input({ lobby: lobbyWith({ fleet: "busy" }) }));
		expect(view.detail).toBe(
			"Every server is in use. Press Play to wait for a slot."
		);
	});

	test("adds the waiting count", () => {
		const one = queueView(input({ lobby: lobbyWith({ queued: 1 }) }));
		expect(one.detail.endsWith(" 1 merc is waiting.")).toBe(true);
		const many = queueView(
			input({ lobby: lobbyWith({ fleet: "busy", queued: 4 }) })
		);
		expect(many.detail).toBe(
			"Every server is in use. Press Play to wait for a slot. 4 mercs are waiting."
		);
	});

	test("a guest is asked to sign in", () => {
		const view = queueView(input({ authenticated: false }));
		expect(view.state).toBe("find");
		expect(view.signIn).toBe(true);
		expect(view.headline).toBe("Sign in with Steam to queue");
		expect(view.detail).toBe(
			"No server is up. Press Play and one starts for you. That takes a few minutes."
		);
	});
	test("an account without Steam is shown the link-Steam line, not a failure", () => {
		const view = queueView(input({ steam: "queue" }));
		expect(view.state).toBe("find");
		expect(view.signIn).toBe(true);
		expect(view.headline).toBe("Link your Steam account to use the queue");
	});
});

describe("words", () => {
	test("formatSlotClock", () => {
		expect(formatSlotClock(120)).toBe("2:00");
		expect(formatSlotClock(65)).toBe("1:05");
		expect(formatSlotClock(-3)).toBe("0:00");
	});

	test("etaWords", () => {
		expect(etaWords(61)).toBe("about 2 min");
		expect(etaWords(59)).toBe("under a minute");
	});

	test("waitingLine lists five names at most", () => {
		// The list holds the player too.
		expect(waitingLine([])).toBe("You are the only merc waiting so far.");
		expect(waitingLine(["Heavy"])).toBe(
			"You are the only merc waiting so far."
		);
		expect(waitingLine(["Heavy", "Medic"])).toBe(
			"2 mercs are waiting: Heavy, Medic."
		);
		expect(waitingLine(["A", "B", "C", "D", "E", "F", "G"])).toBe(
			"7 mercs are waiting: A, B, C, D, E and 2 more."
		);
	});
});

describe("parsing answers", () => {
	test("parseLobby", () => {
		expect(parseLobby(null)).toBeNull();
		expect(parseLobby({ error: "Not found" })).toBeNull();
		expect(parseLobby(lobbyWith({}))?.playlists).toHaveLength(1);
	});

	test("parseQueueStatus", () => {
		expect(parseQueueStatus({ lobby: lobbyWith({}) })).toBeNull();
		expect(
			parseQueueStatus({ lobby: lobbyWith({}), ticket: null })?.ticket
		).toBe(null);
		expect(
			parseQueueStatus({ lobby: lobbyWith({}), ticket: ticketWith({}) })?.ticket
				?.stage
		).toBe("searching");
		expect(parseQueueStatus({ lobby: lobbyWith({}), ticket: 3 })).toBeNull();
	});
});
