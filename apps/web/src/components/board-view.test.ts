import { describe, expect, test } from "bun:test";

import type { ActivityServer } from "@renown/game-data";
import { getPlaylistStates } from "@renown/game-data";

import {
	boardBands,
	boardRows,
	cadenceGroups,
	DEFAULT_BOARD_PREFS,
	difficultyLevel,
	filterRows,
	groupQueueable,
	modeCounts,
	parseBoardPrefs,
	playlistOfEntry,
	sortRows,
} from "./board-view";
import { missionClears } from "./mission-progress";
import { serverPlaylistId } from "./playlist-data";

// Example data only: a fixed day of the schedule and made-up servers.
const NOW = new Date("2026-11-30T10:30:00.000Z");
const PLAYLISTS = getPlaylistStates(NOW);

function server(
	playlistId: ActivityServer["playlistId"],
	mapId: string,
	players: number
): ActivityServer {
	return {
		connectAddress: "127.0.0.1:27015",
		id: `${playlistId}-${mapId}`,
		label: "Example server",
		mapId,
		maxPlayers: 6,
		members: [],
		mission: mapId,
		mode: playlistId === "expeditions" ? "expedition" : "rift",
		playlistId,
		players,
		status: "live",
	};
}

const total = PLAYLISTS.reduce(
	(sum, state) => sum + state.current.entries.length,
	0
);

describe("the mission board", () => {
	test("lists every mission of every playlist, playlist after playlist", () => {
		const rows = boardRows(PLAYLISTS, [], new Set());
		expect(rows).toHaveLength(total);
		expect(rows.map((row) => row.order)).toEqual(rows.map((_, index) => index));
		expect(boardBands(rows).map((band) => band.playlist.id)).toEqual(
			PLAYLISTS.filter((state) => state.current.entries.length > 0).map(
				(state) => state.playlist.id
			)
		);
		for (const [id, count] of modeCounts(rows)) {
			expect(count).toBe(
				PLAYLISTS.find((state) => state.playlist.id === id)?.current.entries
					.length ?? -1
			);
		}
	});

	test("counts mercs on a mission's own playlist only", () => {
		const missions = PLAYLISTS.find(
			(state) => state.playlist.id === "missions"
		);
		const [first] = missions?.current.entries ?? [];
		if (!first) {
			throw new Error("the example day has no mission");
		}
		const rows = boardRows(
			PLAYLISTS,
			[server("missions", first.mapId, 4), server("elite", first.mapId, 3)],
			new Set()
		);
		const row = rows.find((candidate) => candidate.entry.id === first.id);
		expect(row?.live).toBe(4);
		expect(row?.mercs).toBe(4);
		expect(
			filterRows(rows, { live: true, mode: "missions", todo: false })
		).toHaveLength(1);
		expect(sortRows(rows, "busiest")[0]?.entry.id).toBe(first.id);
	});

	test("a server the pool runs as Attack on Teufort counts on no playlist", () => {
		const missions = PLAYLISTS.find(
			(state) => state.playlist.id === "missions"
		);
		const [first] = missions?.current.entries ?? [];
		if (!first) {
			throw new Error("the example day has no mission");
		}
		const aot: ActivityServer = {
			...server(undefined, first.mapId, 5),
			id: "pool-aot",
			mode: "aot",
			serverType: "aot",
		};
		expect(serverPlaylistId(aot)).toBeNull();
		// An older API sends no type: AOT mode is still no playlist.
		expect(serverPlaylistId({ ...aot, serverType: undefined })).toBeNull();
		// Nor is the AOT server of an older API that says Missions, on 2fort.
		expect(
			serverPlaylistId({
				...server(undefined, "ctf_2fort", 0),
				mode: "rift",
				serverType: undefined,
			})
		).toBeNull();
		// What the pool runs it as wins over the playlist it reported before.
		expect(
			serverPlaylistId({
				...server("missions", "x", 0),
				serverType: "gauntlet",
			})
		).toBe("gauntlet");
		const rows = boardRows(
			PLAYLISTS,
			[server("missions", first.mapId, 2), aot],
			new Set()
		);
		expect(rows.find((row) => row.entry.id === first.id)?.mercs).toBe(2);
	});

	test("filters by mode and by what is left to clear", () => {
		const missions = PLAYLISTS.find(
			(state) => state.playlist.id === "missions"
		);
		const [first] = missions?.current.entries ?? [];
		if (!first) {
			throw new Error("the example day has no mission");
		}
		const rows = boardRows(PLAYLISTS, [], new Set([first.id]));
		const onlyMissions = filterRows(rows, {
			live: false,
			mode: "missions",
			todo: false,
		});
		expect(onlyMissions.every((row) => row.playlist.id === "missions")).toBe(
			true
		);
		const todo = filterRows(rows, { live: false, mode: "all", todo: true });
		expect(todo.some((row) => row.entry.id === first.id)).toBe(false);
		// An endless Expedition has nothing to clear, so "to do" leaves it out.
		expect(todo.some((row) => row.entry.mode === "expedition")).toBe(false);
	});

	test("a mission back in rotation is open again, with its earlier clear", () => {
		const missions = PLAYLISTS.find(
			(state) => state.playlist.id === "missions"
		);
		const [done, again] = missions?.current.entries ?? [];
		if (!(done && again)) {
			throw new Error("the example day has too few missions");
		}
		const rows = boardRows(
			PLAYLISTS,
			[],
			missionClears([done.id], [again.id, done.id])
		);
		const row = (id: string) =>
			rows.find((candidate) => candidate.entry.id === id);
		expect(row(done.id)).toMatchObject({ cleared: true, clearedBefore: false });
		expect(row(again.id)).toMatchObject({
			cleared: false,
			clearedBefore: true,
		});
		// Cleared before still counts as to do this round, and pays its XP.
		const todo = filterRows(rows, { live: false, mode: "all", todo: true });
		expect(todo.some((candidate) => candidate.entry.id === again.id)).toBe(
			true
		);
		expect(row(again.id)?.clearXp).toBeGreaterThanOrEqual(200);
		// A plain set knows no earlier rounds.
		const plain = boardRows(PLAYLISTS, [], new Set([done.id]));
		expect(plain.some((candidate) => candidate.clearedBefore)).toBe(false);
		// An Expedition has no clear XP.
		expect(
			rows
				.filter((candidate) => candidate.entry.mode === "expedition")
				.every((candidate) => candidate.clearXp === 0)
		).toBe(true);
	});

	test("sorts without losing a mission, unknown difficulty last", () => {
		const rows = boardRows(PLAYLISTS, [], new Set());
		for (const sort of [
			"mode",
			"ending",
			"easiest",
			"hardest",
			"busiest",
		] as const) {
			expect(sortRows(rows, sort)).toHaveLength(rows.length);
		}
		const easy = sortRows(rows, "easiest").map((row) => row.level);
		const hard = sortRows(rows, "hardest").map((row) => row.level);
		const known = (levels: number[]) => levels.filter((level) => level > 0);
		expect(known(easy)).toEqual([...known(easy)].sort((a, b) => a - b));
		expect(known(hard)).toEqual([...known(hard)].sort((a, b) => b - a));
		if (easy.includes(0)) {
			expect(easy.at(-1)).toBe(0);
			expect(hard.at(-1)).toBe(0);
		}
		const ending = sortRows(rows, "ending").map((row) =>
			Date.parse(row.endsAt)
		);
		expect(ending).toEqual([...ending].sort((a, b) => a - b));
	});

	test("groups the playlists into Daily, Weekly and Every 2 hours", () => {
		const bands = boardBands(boardRows(PLAYLISTS, [], new Set()));
		const groups = cadenceGroups(bands);
		expect(groups.map((group) => group.label)).toEqual(
			["Daily", "Weekly", "Every 2 hours"].filter((label) =>
				groups.some((group) => group.label === label)
			)
		);
		// Every band lands in exactly one group, in the group of its pace.
		expect(groups.flatMap((group) => group.bands)).toHaveLength(bands.length);
		for (const group of groups) {
			for (const band of group.bands) {
				expect(band.playlist.cadence).toBe(group.cadence);
			}
			const soonest = Math.min(
				...group.bands.map((band) => Date.parse(band.endsAt))
			);
			expect(Date.parse(group.endsAt)).toBe(soonest);
		}
		const weekly = groups.find((group) => group.cadence === "weekly");
		expect(weekly?.bands.map((band) => band.playlist.id)).toContain("missions");
		expect(cadenceGroups([])).toEqual([]);
	});

	test("Queue all under Daily and Weekly ticks the group's queueable missions", () => {
		const groups = cadenceGroups(
			boardBands(boardRows(PLAYLISTS, [], new Set()))
		);
		const paced = groups.filter((group) =>
			["daily", "weekly"].includes(group.cadence)
		);
		expect(paced.length).toBeGreaterThan(0);
		for (const group of groups) {
			const ids = group.bands.flatMap((band) =>
				band.rows.map((row) => row.entry.id)
			);
			const takes = paced.includes(group);
			expect(groupQueueable(group, ids)).toEqual(takes ? ids : []);
			// A mission the party may not queue for is left out.
			expect(groupQueueable(group, ids.slice(1))).toEqual(
				takes ? ids.slice(1) : []
			);
			expect(groupQueueable(group, [])).toEqual([]);
		}
	});

	test("finds the playlist of a mission", () => {
		for (const state of PLAYLISTS) {
			for (const entry of state.current.entries) {
				expect(playlistOfEntry(PLAYLISTS, entry.id)).toBe(state.playlist.id);
			}
		}
		expect(playlistOfEntry(PLAYLISTS, "missions:not-on-now")).toBeNull();
	});

	test("reads difficulty and saved choices safely", () => {
		expect(difficultyLevel("normal")).toBe(1);
		expect(difficultyLevel("nightmare")).toBe(5);
		expect(difficultyLevel(null)).toBe(0);
		expect(parseBoardPrefs(null)).toEqual(DEFAULT_BOARD_PREFS);
		expect(parseBoardPrefs("not json")).toEqual(DEFAULT_BOARD_PREFS);
		expect(
			parseBoardPrefs('{"mode":"raids","sort":"random","todo":1}')
		).toEqual(DEFAULT_BOARD_PREFS);
		expect(
			parseBoardPrefs(
				'{"mode":"blitz","sort":"ending","todo":true,"live":true}'
			)
		).toEqual({
			live: true,
			mode: "blitz",
			side: "all",
			sort: "ending",
			todo: true,
		});
	});
});
