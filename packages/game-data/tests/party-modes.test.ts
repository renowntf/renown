import { describe, expect, test } from "bun:test";

import {
	BIG_SQUAD_TEAM_SIZE,
	getPlaylistStates,
	PARTY_MAX_MEMBERS,
	PLAYLIST_IDS,
	PLAYLISTS,
	type PlaylistId,
	partyCapacity,
	STOCK_TEAM_SIZE,
} from "../src/index";

// Thursday 27 Nov 2026, 10:30 UTC, and the four weeks after it.
const NOW = new Date("2026-11-27T10:30:00.000Z");
const DAYS = Array.from(
	{ length: 28 },
	(_, day) => new Date(NOW.getTime() + day * 86_400_000)
);

/** The party's places with one mission of `id` picked, or null when the
 * playlist has nothing on at `at`. */
function seatsFor(id: PlaylistId, at: Date) {
	const states = getPlaylistStates(at);
	const state = states.find((entry) => entry.playlist.id === id);
	const [entry] = state?.current.entries ?? [];
	if (!(state && entry)) {
		return null;
	}
	return {
		bigSquad: state.current.modifiers.includes("big_squad"),
		seats: partyCapacity(states, { entryIds: [entry.id] }).seats,
	};
}

describe("a party's places follow each mode's real size (#62)", () => {
	test("a party holds up to 32, the biggest team of any playlist", () => {
		expect(PARTY_MAX_MEMBERS).toBe(32);
		expect(
			Math.max(...PLAYLISTS.map((playlist) => playlist.maxPlayers))
		).toBe(PARTY_MAX_MEMBERS);
	});

	test("Expeditions: 32 places every day, Big Squad or not", () => {
		const seen = DAYS.map((at) => seatsFor("expeditions", at)).filter(
			(seats) => seats !== null
		);
		expect(seen.length).toBeGreaterThan(0);
		for (const day of seen) {
			expect(day.seats).toBe(32);
		}
	});

	test("every other mode: 6, or 10 on a Big Squad window, never past its own ceiling", () => {
		for (const id of PLAYLIST_IDS.filter((each) => each !== "expeditions")) {
			const ceiling = PLAYLISTS.find((each) => each.id === id)?.maxPlayers ?? 0;
			for (const at of DAYS) {
				const day = seatsFor(id, at);
				if (day === null) {
					continue;
				}
				const team = day.bigSquad ? BIG_SQUAD_TEAM_SIZE : STOCK_TEAM_SIZE;
				expect(day.seats).toBe(Math.min(team, ceiling));
			}
		}
	});

	test("nothing picked: the most any mission on now takes, 32 while Expeditions run", () => {
		const states = getPlaylistStates(NOW);
		const expeditionsOn = states.some(
			(state) =>
				state.playlist.id === "expeditions" && state.current.entries.length > 0
		);
		expect(expeditionsOn).toBe(true);
		const capacity = partyCapacity(states, { entryIds: [] });
		expect(capacity.scope).toBe("any");
		expect(capacity.seats).toBe(32);
	});

	test("the admin's party cap still holds the line", () => {
		const states = getPlaylistStates(NOW);
		expect(partyCapacity(states, { entryIds: [] }, 10).seats).toBe(10);
	});
});
