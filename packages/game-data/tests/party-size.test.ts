import { describe, expect, test } from "bun:test";

import {
	capacityNote,
	partyCapacity,
	partyFullRefusal,
	unfitPickRefusal,
	unfitPicks,
} from "../src/party-size";
import { getPlaylistStates } from "../src/playlist-state";
import type { PlaylistState } from "../src/playlist-types";

// How big a party can be for what it queues for (party-size.ts). Example
// data: a day Missions runs as Big Squad (10) and Invasion does not (6).

const states = getPlaylistStates(new Date("2026-11-28T12:00:00.000Z"));

function playlist(id: string): PlaylistState {
	const state = states.find((entry) => entry.playlist.id === id);
	if (!state || state.current.entries.length === 0) {
		throw new Error(`${id} has no missions on`);
	}
	return state;
}

const [big] = playlist("missions").current.entries;
const [small] = playlist("invasion").current.entries;

describe("partyCapacity", () => {
	test("nothing picked: the biggest team of any mission on now, an Expedition's 32", () => {
		const capacity = partyCapacity(states, { entryIds: [] });
		expect(capacity).toEqual({ scope: "any", seats: 32, title: null });
		expect(capacityNote(capacity)).toBe("the most any mission takes");
		expect(partyFullRefusal(capacity, "That")).toBe(
			"That party is full: no mission on now takes more than 32 mercs."
		);
	});

	test("one pick: that mission's team, by name", () => {
		const capacity = partyCapacity(states, { entryIds: [small?.id ?? ""] });
		expect(capacity).toEqual({
			scope: "mission",
			seats: 6,
			title: small?.title ?? null,
		});
		expect(capacityNote(capacity)).toBeNull();
		expect(partyFullRefusal(capacity, "The")).toBe(
			`The party is full: ${small?.title} takes up to 6 mercs.`
		);
		expect(partyCapacity(states, { entryIds: [big?.id ?? ""] }).seats).toBe(10);
	});

	test("several picks: the biggest of them", () => {
		const capacity = partyCapacity(states, {
			entryIds: [small?.id ?? "", big?.id ?? ""],
		});
		expect(capacity).toEqual({ scope: "picks", seats: 10, title: null });
		expect(capacityNote(capacity)).toBe("the most your picks take");
	});

	test("never past the admin's cap, and picks no longer on count as none", () => {
		expect(partyCapacity(states, { entryIds: [] }, 8).seats).toBe(8);
		expect(partyCapacity(states, { entryIds: ["gone"] }).scope).toBe("any");
	});
});

describe("unfitPicks", () => {
	test("a pick too small for the party is named with a short reason", () => {
		const picks = { entryIds: [small?.id ?? "", big?.id ?? ""] };
		expect(unfitPicks(states, picks, 6)).toEqual([]);
		const [unfit, ...rest] = unfitPicks(states, picks, 8);
		expect(rest).toEqual([]);
		expect(unfit).toEqual({
			entryId: small?.id ?? "",
			reason: "Up to 6 mercs; your party has 8",
			title: small?.title ?? "",
		});
		expect(unfit && unfitPickRefusal(unfit)).toBe(
			`${small?.title}: up to 6 mercs; your party has 8. Untick it or pick a bigger mission.`
		);
		// Past every team, the big one is too small as well.
		expect(unfitPicks(states, picks, 11)).toHaveLength(2);
	});

	test("a party below a mission's minimum still fits: the queue fills it", () => {
		const [elite] = playlist("elite").current.entries;
		expect(playlist("elite").playlist.minPlayers).toBeGreaterThan(1);
		expect(unfitPicks(states, { entryIds: [elite?.id ?? ""] }, 1)).toEqual([]);
	});
});
