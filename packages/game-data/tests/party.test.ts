import { describe, expect, test } from "bun:test";

import {
	ANY_MISSION,
	entryPlaylistId,
	missionKey,
	resolveSelection,
} from "../src/party";

// Example entry ids only.
const A = "missions:mvm_example_a.pop";
const B = "missions:mvm_example_b.pop";
const C = "elite:mvm_example_c.pop";
const D = "expeditions:exp_example_d.pop";
const AVAILABLE = [A, B, C, D];

describe("missionKey", () => {
	test("names a mission the way a game server reports it", () => {
		expect(missionKey("MvM_Decoy_Advanced.pop")).toBe("mvm_decoy_advanced-pop");
		expect(missionKey("mvm_area-52_rc4+hard")).toBe("mvm_area-52_rc4-hard");
	});
});

describe("entryPlaylistId", () => {
	test("reads the playlist of an entry id", () => {
		expect(entryPlaylistId(A)).toBe("missions");
		expect(entryPlaylistId(D)).toBe("expeditions");
		expect(entryPlaylistId("nope:mvm_x.pop")).toBeUndefined();
		expect(entryPlaylistId("mvm_x.pop")).toBeUndefined();
	});
});

describe("resolveSelection", () => {
	test("nothing picked means any mission of every playlist", () => {
		expect(resolveSelection(ANY_MISSION, AVAILABLE, [[]])).toEqual({
			allCleared: false,
			entryIds: [],
			playlistIds: ["missions", "elite", "expeditions"],
		});
	});

	test("picked missions are kept in display order with their playlists", () => {
		expect(
			resolveSelection(
				{ entryIds: [C, A, "missions:mvm_gone.pop"], pick: "chosen" },
				AVAILABLE,
				[[A]]
			)
		).toEqual({
			allCleared: false,
			entryIds: [A, C],
			playlistIds: ["missions", "elite"],
		});
	});

	test("picks that all left the schedule fall back to any mission", () => {
		expect(
			resolveSelection(
				{ entryIds: ["missions:mvm_gone.pop"], pick: "chosen" },
				AVAILABLE,
				[[]]
			)
		).toEqual({
			allCleared: false,
			entryIds: [],
			playlistIds: ["missions", "elite", "expeditions"],
		});
	});

	test("uncompleted drops what every member cleared, most wanted first", () => {
		// Three members: everyone cleared A, two cleared B, nobody cleared C.
		const cleared = [[A, B], [A, B], [A]];
		expect(
			resolveSelection(
				{ entryIds: [A, B, C], pick: "uncompleted" },
				AVAILABLE,
				cleared
			)
		).toEqual({
			allCleared: false,
			entryIds: [C, B],
			playlistIds: ["elite", "missions"],
		});
	});

	test("uncompleted with nothing picked looks at every mission", () => {
		expect(
			resolveSelection({ entryIds: [], pick: "uncompleted" }, AVAILABLE, [
				[A, B, D],
			])
		).toEqual({
			allCleared: false,
			entryIds: [C],
			playlistIds: ["elite"],
		});
	});

	test("with everything cleared the whole pick is in again", () => {
		expect(
			resolveSelection({ entryIds: [A, B], pick: "uncompleted" }, AVAILABLE, [
				[A, B],
				[A, B, C],
			])
		).toEqual({
			allCleared: true,
			entryIds: [A, B],
			playlistIds: ["missions"],
		});
		expect(
			resolveSelection({ entryIds: [], pick: "uncompleted" }, AVAILABLE, [
				AVAILABLE,
			])
		).toEqual({
			allCleared: true,
			entryIds: [],
			playlistIds: ["missions", "elite", "expeditions"],
		});
	});
});
