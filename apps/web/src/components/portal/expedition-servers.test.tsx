import { beforeAll, describe, expect, test } from "bun:test";
import { type ActivityServer, getPlaylistStates } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { PartyState } from "../use-party";
import type { ExpeditionServers as ExpeditionServersType } from "./expedition-servers";

// The live servers' card is as tall in the first HTML as with the browser's
// own answer, and never says "no server is up" before there is an answer.

let ExpeditionServers: typeof ExpeditionServersType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ ExpeditionServers } = await import("./expedition-servers"));
}, 30_000);

// Example data only.
const SELECTED = getPlaylistStates(new Date("2026-11-30T10:30:00.000Z")).find(
	(state) => state.playlist.id === "expeditions"
);
const SEEDED = {
	connectAddress: null,
	id: "s1",
	label: "Expedition 1",
	mapId: "mvm_decoy",
	maxPlayers: 10,
	members: [],
	mission: "",
	mode: "expedition",
	players: 4,
} as unknown as ActivityServer;

const GREY_BUTTON = /<button[^>]*disabled/;
const NONE_UP = "No Expedition server is up right now";

const OPEN = { ...SEEDED, connectAddress: "203.0.113.5:27015" };
const IN_QUEUE = "Your party is already in the queue";

/** A party of `count` mercs led by this one, in the queue or not. */
function partyOf(
	count: number,
	{ joining = false, queued = false } = {}
): PartyState {
	return {
		busy: (action: string) => joining && action === "queue",
		status: {
			open: true,
			party: {
				members: Array.from({ length: count }, (_, index) => ({
					displayName: `Example Merc ${index + 1}`,
					leader: index === 0,
					steamId: `7656119800000000${index + 1}`,
					you: index === 0,
				})),
			},
			queue: queued ? { match: null, stage: "searching" } : null,
		},
	} as unknown as PartyState;
}

/** The tag of the first line's Join now, with its attributes. */
function lineButton(html: string): string {
	return (
		html
			.match(/<button[^>]*>/g)
			?.find((tag) => tag.includes('data-testid="expedition-join"')) ?? ""
	);
}

function draw(
	activity: ActivityServer[] | null,
	joinPending = false,
	party?: PartyState
) {
	if (!SELECTED) {
		throw new Error("the example schedule has no Expeditions");
	}
	return renderToStaticMarkup(
		<ExpeditionServers
			activity={activity}
			asking
			joinPending={joinPending}
			onJoin={() => undefined}
			party={party}
			selected={SELECTED}
		/>
	);
}

describe("the live servers before the browser has asked", () => {
	test("the page's own servers stand there, with nothing to press yet", () => {
		const html = draw([SEEDED]);
		expect(html).toContain('data-testid="expedition-server"');
		expect(html).toContain("1 up · 4 mercs playing");
		expect(html).toMatch(GREY_BUTTON);
	});

	test("none up is only said when it is known", () => {
		expect(draw([])).toContain(NONE_UP);
		const unknown = draw(null);
		expect(unknown).not.toContain(NONE_UP);
		expect(unknown).not.toContain("0 up");
		expect(unknown).toContain('data-slot="skeleton"');
	});

	test("slots held for mercs who dropped out are not offered", () => {
		expect(draw([OPEN])).toContain("Join now");
		expect(draw([OPEN])).not.toContain("held");
		const held = draw([{ ...OPEN, heldSlots: 6 }]);
		expect(held).toContain("4 / 10 mercs, 6 held");
		expect(held).toContain("Full");
		expect(held).toMatch(GREY_BUTTON);
	});

	test("Join now through the queue keeps its room while no server has any", () => {
		expect(draw([], true)).toContain("xs-join pl-hold");
		expect(draw([], false)).not.toContain("xs-join");
		expect(draw([SEEDED], true)).not.toContain("xs-join");
	});
});

describe("Join now on a server's line", () => {
	test("rests while the party is in the queue, and says why", () => {
		const html = draw([OPEN], false, partyOf(2, { queued: true }));
		expect(lineButton(html)).toContain("disabled");
		expect(html).toContain(IN_QUEUE);
		const joining = draw([OPEN], false, partyOf(2, { joining: true }));
		expect(lineButton(joining)).toContain("disabled");
		expect(joining).toContain("Your party is joining the queue");
	});

	test("works for a party that is not in the queue", () => {
		const html = draw([OPEN], false, partyOf(2));
		expect(lineButton(html)).toContain("expedition-join");
		expect(lineButton(html)).not.toContain("disabled");
		expect(html).not.toContain(IN_QUEUE);
	});

	test("stays a direct join for a merc on their own", () => {
		const html = draw([OPEN], false, partyOf(1, { queued: true }));
		expect(lineButton(html)).toContain("expedition-join");
		expect(lineButton(html)).not.toContain("disabled");
		expect(html).not.toContain(IN_QUEUE);
	});
});
