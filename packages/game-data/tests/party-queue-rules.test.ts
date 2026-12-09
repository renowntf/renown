import { describe, expect, test } from "bun:test";

import { DEFAULT_OPERATION_CONFIG } from "../src/admin-config";
import {
	isQueueEntryId,
	QUEUE_MAX_ENTRIES,
	queueCapText,
} from "../src/party-queue-rules";
import { PLAYLIST_MAX_ENTRIES } from "../src/playlist-sizes";
import { getPlaylistStates } from "../src/playlist-state";
import { PLAYLIST_IDS } from "../src/playlists";
import { receivedPing, reportedPing } from "../src/regions";

// What one queue request may name (party-queue-rules.ts). Example data only:
// a fixed stretch of the schedule.

const START = Date.parse("2026-12-01T00:00:00.000Z");
const SIX_HOURS = 6 * 60 * 60 * 1000;
/** Admin's largest settings: the fullest windows the schedule can have. */
const FULLEST = {
	operation: {
		...DEFAULT_OPERATION_CONFIG,
		dailyExpeditionCount: 99,
		weeklyMissionCount: 99,
	},
};

describe("the queue's entry ids", () => {
	test("every entry of every playlist, 60 days at Admin's largest, is one a queue can name", () => {
		const most: Record<string, number> = {};
		for (let step = 0; step < 240; step += 1) {
			const states = getPlaylistStates(
				new Date(START + step * SIX_HOURS),
				FULLEST
			);
			for (const state of states) {
				const { entries } = state.current;
				most[state.playlist.id] = Math.max(
					most[state.playlist.id] ?? 0,
					entries.length
				);
				for (const entry of entries) {
					expect({ id: entry.id, ok: isQueueEntryId(entry.id) }).toEqual({
						id: entry.id,
						ok: true,
					});
				}
			}
		}
		expect(Object.keys(most).sort()).toEqual([...PLAYLIST_IDS].sort());
		for (const id of PLAYLIST_IDS) {
			expect({ id, most: most[id] }).toEqual({
				id,
				most: PLAYLIST_MAX_ENTRIES[id],
			});
		}
		// Queue all on every playlist at once fits in one request.
		const total = Object.values(most).reduce((sum, count) => sum + count, 0);
		expect(total).toBe(QUEUE_MAX_ENTRIES);
	});

	test("an unknown playlist or a bad map name is not an entry id", () => {
		expect(isQueueEntryId("raid:mvm_example.pop")).toBe(true);
		expect(isQueueEntryId("mars:mvm_example.pop")).toBe(false);
		expect(isQueueEntryId("missions:")).toBe(false);
		expect(isQueueEntryId("missions:mvm example")).toBe(false);
		expect(isQueueEntryId(`missions:${"a".repeat(97)}`)).toBe(false);
		expect(isQueueEntryId(42)).toBe(false);
	});

	test("the cap is said in words", () => {
		expect(queueCapText(1)).toContain(`at most ${QUEUE_MAX_ENTRIES} missions`);
		expect(queueCapText(1)).toContain("1 was not added");
		expect(queueCapText(3)).toContain("3 were not added");
	});
});

describe("ping readings", () => {
	const READINGS = [0, 0.4, 1999.6, 2000, 2500, Number.NaN];

	test("the browser sends a whole ms from 1 to 2000, or null", () => {
		expect(READINGS.map(reportedPing)).toEqual([1, 1, 2000, 2000, 2000, null]);
		expect(reportedPing(null)).toBeNull();
		expect(reportedPing(Number.POSITIVE_INFINITY)).toBeNull();
	});

	test("the API rounds a number and takes one out of range as no answer", () => {
		expect(READINGS.map(receivedPing)).toEqual([
			null,
			null,
			2000,
			2000,
			null,
			null,
		]);
		expect(receivedPing(null)).toBeNull();
		expect(receivedPing(12.5)).toBe(13);
	});
});
