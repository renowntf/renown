import { describe, expect, test } from "bun:test";
import type { PartyMember, PartyQueue, PartyStatus } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { PartyState } from "../use-party";
import { queuedWithoutYou, waitingLine } from "./party-ready";
import { QueueAction } from "./queue-action";

// Ready up on the Play screen: the leader's Find a game waits for every
// member, a member gets Ready up instead, only the leader's button stops the
// queue for everyone, and a party in the queue without you says so. Example
// data only: made-up mercs and times.

const AT = "2026-12-15T08:00:00.000Z";
const NOW = Date.parse(AT);

function member(index: number, fields: Partial<PartyMember> = {}): PartyMember {
	return {
		arrivedAt: null,
		away: false,
		cleared: [],
		displayName: `Example Merc ${index}`,
		image: null,
		leader: index === 1,
		queued: false,
		ready: index === 1,
		steamId: `76561198${String(index).padStart(9, "0")}`,
		you: index === 1,
		...fields,
	};
}

const SEARCHING: PartyQueue = {
	entryIds: [],
	etaSeconds: null,
	joinedAt: AT,
	match: null,
	position: 1,
	stage: "searching",
};

const MATCHED: PartyQueue = {
	...SEARCHING,
	match: {
		connectAddress: "203.0.113.5:27015",
		entryId: null,
		expiresAt: AT,
		label: "Example Missions",
		serverId: "teufort-01",
	},
	position: 0,
	stage: "ready",
};

function statusOf(
	members: readonly PartyMember[],
	queue: PartyQueue | null = null
): PartyStatus {
	return {
		generatedAt: AT,
		invites: [],
		lobby: { generatedAt: AT, playlists: [] },
		me: {
			cleared: [],
			displayName: "Example Merc 1",
			image: null,
			steamId: member(1).steamId,
		},
		open: true,
		party: {
			code: "ABCDEFGH",
			id: "example-party",
			members,
			pending: [],
			selection: { entryIds: [], pick: "chosen" },
		},
		queue,
	};
}

/** The queue block as the page draws it. */
function drawn(status: PartyStatus): string {
	const party = {
		busy: () => false,
		selection: { entryIds: [], pick: "chosen" },
		status,
	} as unknown as PartyState;
	return renderToStaticMarkup(
		<QueueAction now={NOW} party={party} playlists={[]} />
	);
}

/** The tag of one button, with its attributes. */
function button(html: string, testId: string): string | null {
	return (
		html
			.match(/<button[^>]*>/g)
			?.find((tag) => tag.includes(`data-testid="${testId}"`)) ?? null
	);
}

/** The second merc's own page. */
const asMember = { leader: false, you: true };
const asOther = { you: false };

describe("Ready up", () => {
	test("the leader's button waits and says for whom", () => {
		const one = drawn(statusOf([member(1), member(2)]));
		expect(button(one, "queue-button")).toContain("disabled");
		expect(one).toContain("Waiting for Example Merc 2 to ready up");
		const all = drawn(statusOf([member(1), member(2, { ready: true })]));
		expect(button(all, "queue-button")).not.toContain("disabled");
		expect(all).not.toContain("Waiting for");
	});

	test("the words for nobody, one, two and more", () => {
		expect(waitingLine([member(1), member(2, { ready: true })])).toBeNull();
		expect(waitingLine([member(1), member(2), member(3)])).toBe(
			"Waiting for Example Merc 2 and Example Merc 3 to ready up"
		);
		expect(waitingLine([member(1), member(2), member(3), member(4)])).toBe(
			"Waiting for 3 mercs to ready up"
		);
		// An API without a ready-up: nobody to wait for.
		expect(
			waitingLine([member(1), member(2, { ready: undefined })])
		).toBeNull();
	});

	test("a member readies up, and presses again to back out", () => {
		const waits = drawn(statusOf([member(1, asOther), member(2, asMember)]));
		expect(button(waits, "queue-button")).toBeNull();
		expect(button(waits, "ready-button")).toContain('aria-pressed="false"');
		expect(waits).toContain("Ready up");
		const ready = drawn(
			statusOf([member(1, asOther), member(2, { ...asMember, ready: true })])
		);
		expect(button(ready, "ready-button")).toContain('aria-pressed="true"');
		expect(ready).toContain("Press to back out");
	});

	test("a merc on their own just finds a game", () => {
		const html = drawn(statusOf([member(1)]));
		expect(button(html, "queue-button")).not.toContain("disabled");
		expect(button(html, "ready-button")).toBeNull();
	});
});

describe("In the middle of a wave", () => {
	const line = "Example Merc 2 is in a wave. Queue when it ends.";
	const ready = member(2, { ready: true });

	test("Find a game is off with the API's line, and on without one", () => {
		const status = statusOf([member(1), ready]);
		const off = drawn({ ...status, waveBlock: line });
		expect(button(off, "queue-button")).toContain("disabled");
		expect(off).toContain(line);
		// The wave ended, or an API from before the line.
		for (const over of [{ ...status, waveBlock: null }, status]) {
			expect(button(drawn(over), "queue-button")).not.toContain("disabled");
		}
	});

	test("Rejoin and Ready up stay on", () => {
		const back = drawn({
			...statusOf([member(1)]),
			rejoin: {
				connectAddress: "203.0.113.5:27015",
				entryId: null,
				expiresAt: new Date(NOW + 60_000).toISOString(),
				label: "Example Missions",
				mapId: "mvm_example",
				playlistId: "missions",
				serverId: "teufort-01",
			},
			waveBlock: "You are in a wave. Queue when it ends.",
		});
		expect(button(back, "rejoin-button")).not.toContain("disabled");
		const asked = drawn({
			...statusOf([member(1, asOther), member(2, asMember)]),
			waveBlock: line,
		});
		expect(button(asked, "ready-button")).not.toContain("disabled");
	});
});

describe("Leaving the queue", () => {
	const inQueue = { queued: true, ready: true };

	test("only the leader's button stops it for everyone", () => {
		const leader = [member(1, inQueue), member(2, inQueue)];
		const other = [
			member(1, { ...inQueue, ...asOther }),
			member(2, { ...inQueue, ...asMember }),
		];
		expect(drawn(statusOf(leader, SEARCHING))).toContain("Stop queue");
		expect(drawn(statusOf(leader, MATCHED))).toContain("Abandon for all");
		expect(drawn(statusOf(other, SEARCHING))).toContain("Leave queue");
		expect(drawn(statusOf(other, MATCHED))).not.toContain("Abandon for all");
		expect(drawn(statusOf([member(1, inQueue)], SEARCHING))).toContain(
			"Leave queue"
		);
	});

	test("cancelling a found match warns only while that counts", () => {
		const found = statusOf([member(1, inQueue)], MATCHED);
		const clean = {
			cooldownUntil: null,
			line: null,
			nextCooldownMinutes: 0,
			offences: 0,
		};
		const warning = "Cancelling now counts";
		expect(drawn(found)).not.toContain(warning);
		expect(drawn({ ...found, conduct: clean })).not.toContain(warning);
		expect(drawn({ ...found, conduct: { ...clean, counts: true } })).toContain(
			warning
		);
	});

	test("a party in the queue without you says so", () => {
		const left = statusOf([
			member(1, { ...inQueue, ...asOther }),
			member(2, asMember),
		]);
		expect(queuedWithoutYou(left)).toBe(true);
		const html = drawn(left);
		expect(html).toContain("Your party is in the queue without you");
		expect(button(html, "queue-stop")).toBeNull();

		const leaderOut = drawn(statusOf([member(1), member(2, inQueue)]));
		expect(button(leaderOut, "queue-stop")).not.toBeNull();
	});

	test("on the party's server nobody is told they are out of the queue", () => {
		expect(
			queuedWithoutYou(
				statusOf([member(1, { arrivedAt: AT }), member(2, inQueue)])
			)
		).toBe(false);
	});
});
