import { describe, expect, test } from "bun:test";

import {
	getPlaylistStates,
	type PartyHandover,
	type PartyMember,
	type PartyStatus,
} from "@renown/game-data";

import { pickableIds, pickGroups } from "./mission-pick";
import { parsePartyStatus } from "./party-parse";
import {
	partyCodeFromInput,
	partyFull,
	partySeats,
	partySlots,
} from "./party-roster";

// Example data only: made-up mercs and a fixed day of the schedule.
const NOW = new Date("2026-11-27T10:30:00.000Z");

function member(index: number): PartyMember {
	return {
		arrivedAt: null,
		away: false,
		cleared: [],
		displayName: `Example Merc ${index}`,
		image: null,
		leader: index === 1,
		steamId: `76561198${String(index).padStart(9, "0")}`,
		you: index === 1,
	};
}

function statusWith(size: number, pending = 0): PartyStatus {
	return {
		generatedAt: NOW.toISOString(),
		invites: [],
		lobby: { generatedAt: NOW.toISOString(), playlists: [] },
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
			members: Array.from({ length: size }, (_, index) => member(index + 1)),
			pending: Array.from({ length: pending }, (_, index) => ({
				displayName: `Example Invite ${index + 1}`,
				image: null,
				sentAt: NOW.toISOString(),
				steamId: `76561198${String(100 + index).padStart(9, "0")}`,
			})),
			selection: { entryIds: [], pick: "chosen" },
		},
		queue: null,
	};
}

describe("party seats", () => {
	test("a party shows six places until six are taken", () => {
		expect(partySeats(statusWith(1))).toBe(6);
		expect(partySeats(statusWith(5))).toBe(6);
		expect(partySeats(statusWith(5, 1))).toBe(10);
		expect(partySlots(statusWith(6)).slots).toHaveLength(10);
		expect(partySlots(statusWith(10)).slots).toHaveLength(10);
	});

	test("with the API's count, the party holds the team of its queue", () => {
		const capacity = { scope: "mission", seats: 10, title: "Example" } as const;
		expect(partySeats({ ...statusWith(1), capacity })).toBe(10);
		const six = { ...capacity, seats: 6 };
		expect(partySeats({ ...statusWith(1), capacity: six })).toBe(6);
		expect(partyFull({ ...statusWith(6), capacity: six })).toBe(true);
		expect(partyFull({ ...statusWith(6), capacity })).toBe(false);
		// Members past the count keep their places.
		expect(partySlots({ ...statusWith(8), capacity: six }).slots).toHaveLength(
			8
		);
		expect(parsePartyStatus({ ...statusWith(1), capacity })?.capacity).toEqual(
			capacity
		);
		expect(parsePartyStatus({ ...statusWith(1) })?.capacity).toBeUndefined();
	});
});

describe("missions a party can pick", () => {
	const playlists = getPlaylistStates(NOW);

	test("a stock party can pick every playlist", () => {
		const groups = pickGroups(playlists, 4);
		expect(groups.every((group) => group.fit.ok)).toBe(true);
	});

	test("a party of eight keeps only the windows that run Big Squad", () => {
		const groups = pickGroups(playlists, 8);
		const blitz = groups.find((group) => group.playlist.id === "blitz");
		expect(blitz?.fit.ok).toBe(false);
		for (const group of groups) {
			expect(group.fit.ok).toBe(group.fit.teamSize >= 8);
		}
		const ids = pickableIds(groups);
		expect(ids.some((id) => id.startsWith("blitz:"))).toBe(false);
	});
});

describe("reading who leads and what members suggest", () => {
	test("suggestions and the last handover come through, an older API gives none", () => {
		const answer = statusWith(2);
		const party = answer.party;
		if (!party) {
			throw new Error("example party missing");
		}
		const handover: PartyHandover = {
			at: NOW.toISOString(),
			from: { displayName: "Example Merc 2", steamId: member(2).steamId },
			reason: "away",
			to: { displayName: "Example Merc 1", steamId: member(1).steamId },
		};
		const read = parsePartyStatus({
			...answer,
			party: {
				...party,
				handover,
				members: [{ ...member(1), wants: ["missions:a", 7] }, { ...member(2) }],
			},
		});
		expect(read?.party?.members.map((entry) => entry.wants)).toEqual([
			["missions:a"],
			[],
		]);
		expect(read?.party?.handover).toEqual(handover);

		const odd = parsePartyStatus({
			...answer,
			party: { ...party, handover: { ...handover, reason: "vote" } },
		});
		expect(odd?.party?.handover).toBeNull();
	});
});

describe("reading rotation rounds", () => {
	const answer = (me: Record<string, unknown>) =>
		parsePartyStatus({ ...statusWith(1), me: { ...statusWith(1).me, ...me } });

	test("keeps this round's clears apart from earlier rounds'", () => {
		const read = answer({
			cleared: ["missions:a"],
			clearedBefore: ["missions:b", 7, "elite:c"],
		});
		expect(read?.me.cleared).toEqual(["missions:a"]);
		expect(read?.me.clearedBefore).toEqual(["missions:b", "elite:c"]);
	});

	test("an older API that sends no earlier rounds reads as none", () => {
		expect(answer({ cleared: ["missions:a"] })?.me.clearedBefore).toEqual([]);
	});
});

describe("joining with a typed code or a pasted link", () => {
	// Example codes only, in the API's alphabet.
	test("reads a code the way the API does", () => {
		expect(partyCodeFromInput("P2RWD9TA")).toBe("P2RWD9TA");
		expect(partyCodeFromInput("  p2rw-d9ta ")).toBe("P2RWD9TA");
		expect(partyCodeFromInput("p2rw d9ta")).toBe("P2RWD9TA");
	});

	test("takes the code out of an invite link", () => {
		expect(partyCodeFromInput("https://renown.tf/play?party=P2RWD9TA")).toBe(
			"P2RWD9TA"
		);
		expect(partyCodeFromInput("renown.tf/play?party=p2rwd9ta")).toBe(
			"P2RWD9TA"
		);
		expect(
			partyCodeFromInput("http://localhost:3001/play?party=P2RWD9TA&x=1")
		).toBe("P2RWD9TA");
	});

	test("answers null for anything that is not a code", () => {
		expect(partyCodeFromInput("")).toBeNull();
		expect(partyCodeFromInput("   ")).toBeNull();
		expect(partyCodeFromInput("ABC")).toBeNull();
		// I, O, 0 and 1 are never in a code.
		expect(partyCodeFromInput("P2RWD9TO")).toBeNull();
		expect(partyCodeFromInput("https://renown.tf/play")).toBeNull();
		expect(partyCodeFromInput("https://renown.tf/play?party=nope")).toBeNull();
	});
});
