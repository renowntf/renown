import { describe, expect, test } from "bun:test";

import { getPlaylistStates, type PortalSnapshot } from "@renown/game-data";

import { clearedBefore } from "../mission-progress";
import type { PartyState } from "../use-party";
import { clearedMissions } from "./play-state";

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
