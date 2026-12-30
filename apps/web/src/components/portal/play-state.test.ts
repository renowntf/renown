import { describe, expect, test } from "bun:test";

import {
	getPlaylistStates,
	type PartyQueue,
	type PortalSnapshot,
} from "@renown/game-data";

import { clearedBefore } from "../mission-progress";
import { mapHeroImage } from "../playlist-data";
import type { PartyState } from "../use-party";
import {
	actionPending,
	chosenMissionPhoto,
	clearedMissions,
	queuedEntry,
} from "./play-state";

// Example data only: a fixed day of the schedule and a made-up merc.
const NOW = new Date("2026-11-30T10:30:00.000Z");
const PLAYLISTS = getPlaylistStates(NOW);
const SELECTED = PLAYLISTS[0];
const NO_CONTRACTS = { missionContracts: [] } as unknown as PortalSnapshot;

const entries = PLAYLISTS.flatMap((state) => state.current.entries);
const finite = entries.filter((entry) => entry.mode !== "expedition");
const endless = entries.filter((entry) => entry.mode === "expedition");

function partyOf(me: { cleared: string[]; clearedBefore?: string[] }) {
	return { status: { me } } as unknown as PartyState;
}

function read(party: PartyState | undefined, snapshot = NO_CONTRACTS) {
	if (!SELECTED) {
		throw new Error("the example schedule has no playlist");
	}
	return clearedMissions(true, PLAYLISTS, SELECTED, snapshot, party);
}

describe("what the merc cleared, by rotation round", () => {
	test("the schedule has missions and Expeditions to tell apart", () => {
		expect(finite.length).toBeGreaterThan(1);
		expect(endless.length).toBeGreaterThan(0);
	});

	test("this round is cleared; an earlier round is open again", () => {
		const [now, earlier] = finite.map(({ id }) => id);
		const clears = read(
			partyOf({ cleared: [now ?? ""], clearedBefore: [earlier ?? ""] })
		);
		expect([...clears]).toEqual([now ?? ""]);
		expect([...clearedBefore(clears)]).toEqual([earlier ?? ""]);
	});

	test("a clear the contracts alone know counts as an earlier round", () => {
		const mission = finite.find((entry) => entry.popfile);
		const snapshot = {
			missionContracts: [
				{
					goal: 1,
					mission: mission?.popfile,
					progress: 1,
					statKey: "missionsCompleted",
				},
			],
		} as unknown as PortalSnapshot;
		const clears = read(partyOf({ cleared: [] }), snapshot);
		expect(clears.size).toBe(0);
		expect(clearedBefore(clears).has(mission?.id ?? "")).toBe(true);
	});

	test("an Expedition has nothing to clear on the board, in any round", () => {
		const ids = endless.map(({ id }) => id);
		const clears = read(partyOf({ cleared: ids, clearedBefore: ids }));
		expect(clears.size).toBe(0);
		expect(clearedBefore(clears).size).toBe(0);
	});

	test("a guest sees no marks", () => {
		if (!SELECTED) {
			throw new Error("the example schedule has no playlist");
		}
		const clears = clearedMissions(
			false,
			PLAYLISTS,
			SELECTED,
			NO_CONTRACTS,
			partyOf({ cleared: finite.map(({ id }) => id) })
		);
		expect(clears.size).toBe(0);
		expect(clearedBefore(clears).size).toBe(0);
	});
});

function queueOf(entryIds: string[], matchEntryId: string | null): PartyQueue {
	return {
		entryIds,
		etaSeconds: null,
		joinedAt: NOW.toISOString(),
		match: matchEntryId
			? ({ entryId: matchEntryId } as PartyQueue["match"])
			: null,
		position: matchEntryId ? 0 : 1,
		stage: matchEntryId ? "ready" : "searching",
	};
}

describe("the button on its way (#319)", () => {
	const OPEN = { open: true, status: "ready" } as const;
	const party = (availability: PartyState["availability"]) =>
		({ availability, status: null }) as unknown as PartyState;

	test("waits for the gate, the servers and the party", () => {
		const asking = { open: true, status: "loading" } as const;
		expect(actionPending("ready", 2, party("ready"), asking)).toBe(true);
		expect(actionPending("loading", 0, party("ready"), OPEN)).toBe(true);
		expect(actionPending("ready", 2, party("loading"), OPEN)).toBe(true);
		expect(actionPending("ready", 2, party("ready"), OPEN)).toBe(false);
	});

	test("closed: enlisting waits for the gate alone", () => {
		const shut = { open: false, status: "ready" } as const;
		expect(actionPending("loading", 0, party("loading"), shut)).toBe(false);
	});

	test("nothing is on its way without a network", () => {
		const asking = { open: false, status: "loading" } as const;
		expect(actionPending("offline", 0, party("loading"), asking)).toBe(false);
	});
});

describe("the mission a queue shows (#86)", () => {
	// Two missions on different maps, from different playlists when the
	// schedule has them: the sheet shows one, the match is on the other.
	const first = finite[0];
	const other =
		finite.find(
			(entry) =>
				entry.mapId !== first?.mapId &&
				PLAYLISTS.find((state) => state.current.entries.includes(entry)) !==
					SELECTED
		) ?? finite.find((entry) => entry.mapId !== first?.mapId);

	test("the example schedule has two maps", () => {
		expect(first).toBeDefined();
		expect(other).toBeDefined();
	});

	test("no queue, or a queue for any mission, keeps the sheet's own", () => {
		expect(queuedEntry(PLAYLISTS, null, first?.id ?? null)).toBeNull();
		expect(
			queuedEntry(PLAYLISTS, queueOf([], null), first?.id ?? null)
		).toBeNull();
	});

	test("a ready match shows its mission and playlist, not the sheet's", () => {
		const shown = queuedEntry(
			PLAYLISTS,
			queueOf([], other?.id ?? null),
			first?.id ?? null
		);
		expect(shown?.entry.id).toBe(other?.id);
		expect(shown?.state.current.entries).toContain(other);
	});

	test("searching keeps the sheet's mission when the queue takes it", () => {
		const both = [other?.id ?? "", first?.id ?? ""];
		expect(
			queuedEntry(PLAYLISTS, queueOf(both, null), first?.id ?? null)?.entry.id
		).toBe(first?.id);
	});

	test("searching for other missions shows the first of them", () => {
		expect(
			queuedEntry(
				PLAYLISTS,
				queueOf([other?.id ?? ""], null),
				first?.id ?? null
			)?.entry.id
		).toBe(other?.id);
	});

	test("a match on a mission gone from the rotation shows nothing new", () => {
		expect(
			queuedEntry(PLAYLISTS, queueOf([], "gone-mission"), null)
		).toBeNull();
	});

	test("the other screens' photo is the match's map", () => {
		expect(
			chosenMissionPhoto(
				PLAYLISTS,
				SELECTED?.playlist.id ?? "",
				first?.id ?? null,
				queueOf([], other?.id ?? null)
			)
		).toBe(mapHeroImage(other?.mapId));
	});
});
