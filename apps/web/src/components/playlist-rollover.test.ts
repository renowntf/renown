import { describe, expect, test } from "bun:test";
import {
	getPlaylistState,
	getPlaylistStates,
	type PlaylistState,
} from "@renown/game-data";

import { playlistRoller } from "./playlist-rollover";

// The playlists as the clock runs: the same list, so no screen is drawn again
// (#322), until a window ends. Example data only: a fixed day of the schedule.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const START = Date.parse("2026-12-09T08:00:00.000Z");
const BASE = getPlaylistStates(new Date(START));

const endOf = (state: PlaylistState) => Date.parse(state.current.endsAt);
/** When the first of them rolls over. */
const FIRST = Math.min(...BASE.map(endOf));

/** What the page showed when it worked the list out afresh every second. */
function afresh(at: number): readonly PlaylistState[] {
	return BASE.map((state) => {
		if (at < endOf(state)) {
			return state;
		}
		const { next, playlist } = state;
		return at < Date.parse(next.endsAt)
			? {
					current: next,
					next: getPlaylistState(playlist.id, new Date(next.endsAt)).current,
					playlist,
				}
			: getPlaylistState(playlist.id, new Date(at));
	});
}

describe("the playlists between two rollovers", () => {
	test("are the list the API sent", () => {
		const roll = playlistRoller(BASE);
		expect(roll(START)).toBe(BASE);
		expect(roll(START + 1000)).toBe(BASE);
		expect(roll(FIRST - 1)).toBe(BASE);
	});

	test("are one list again after a rollover", () => {
		const roll = playlistRoller(BASE);
		const rolled = roll(FIRST);
		expect(rolled).not.toBe(BASE);
		expect(roll(FIRST + 1000)).toBe(rolled);
	});
});

describe("a rollover", () => {
	test("brings the next window at the very end of this one", () => {
		const rolled = playlistRoller(BASE)(FIRST);
		for (const [index, state] of BASE.entries()) {
			const shown = rolled[index];
			if (endOf(state) > FIRST) {
				expect(shown).toBe(state);
			} else {
				expect(shown?.current).toBe(state.next);
				expect(shown?.next.startsAt).toBe(state.next.endsAt);
			}
		}
	});

	test("is not missed over nine days on one page", () => {
		const roll = playlistRoller(BASE);
		for (let at = START; at < START + 9 * DAY; at += 3 * HOUR + 7 * MINUTE) {
			expect(roll(at)).toEqual(afresh(at));
		}
	}, 30_000);

	test("after both windows of the answer comes from the schedule", () => {
		const roll = playlistRoller(BASE);
		const at = START + 15 * DAY;
		const shown = roll(at);
		for (const { current } of shown) {
			expect(Date.parse(current.startsAt)).toBeLessThanOrEqual(at);
			expect(Date.parse(current.endsAt)).toBeGreaterThan(at);
		}
		expect(roll(at + 1000)).toBe(shown);
	});

	test("is taken back when the clock turns out to be fast", () => {
		const roll = playlistRoller(BASE);
		expect(roll(FIRST + MINUTE)).not.toBe(BASE);
		expect(roll(FIRST - MINUTE)).toBe(BASE);
	});
});

test("a broken end time still gives one list for one time", () => {
	const broken = BASE.map((state) => ({
		...state,
		current: { ...state.current, endsAt: "soon" },
		next: { ...state.next, endsAt: "later" },
	}));
	const roll = playlistRoller(broken);
	// A new list for the same time would have React draw without end.
	expect(roll(START)).toBe(roll(START));
	expect(roll(START).map(endOf).every(Number.isFinite)).toBe(true);
});
