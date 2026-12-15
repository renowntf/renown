import { describe, expect, test } from "bun:test";

import { DEFAULT_ADMIN_CONFIG } from "./admin-config";
import { playlistOverrideKey } from "./playlist-overrides";
import { getPlaylistNextMap, getPlaylistState } from "./playlist-state";
import {
	ROTATION_PAST,
	ROTATION_UPCOMING,
	type RecordedWindow,
	rotationAnswer,
	rotationEditPlan,
} from "./rotation-admin";
import { parseRotationAnswer } from "./rotation-admin-parse";

const NOW = new Date("2026-12-15T09:30:00.000Z");

function missions(config = DEFAULT_ADMIN_CONFIG) {
	const answer = rotationAnswer(NOW, config, []);
	const playlist = answer.playlists.find((entry) => entry.id === "missions");
	if (!playlist) {
		throw new Error("Missions is missing");
	}
	return playlist;
}

describe("admin rotations", () => {
	test("every playlist shows its past, running and coming windows in order", () => {
		const answer = rotationAnswer(NOW, DEFAULT_ADMIN_CONFIG, []);
		expect(answer.playlists.length).toBeGreaterThan(0);
		for (const playlist of answer.playlists) {
			const whens = playlist.windows.map((window) => window.when);
			expect(whens.filter((when) => when === "past")).toHaveLength(
				ROTATION_PAST
			);
			expect(whens.filter((when) => when === "upcoming")).toHaveLength(
				ROTATION_UPCOMING
			);
			expect(whens[ROTATION_PAST]).toBe("current");
			for (let index = 1; index < playlist.windows.length; index++) {
				expect(playlist.windows[index]?.startsAt).toBe(
					playlist.windows[index - 1]?.endsAt as string
				);
			}
			const current = playlist.windows[ROTATION_PAST];
			expect(Date.parse(current?.startsAt ?? "")).toBeLessThanOrEqual(
				NOW.getTime()
			);
			expect(Date.parse(current?.endsAt ?? "")).toBeGreaterThan(NOW.getTime());
			expect(playlist.pool.length).toBeGreaterThan(0);
		}
	});

	test("a past window shows what was recorded, else what today's settings make of it", () => {
		const playlist = missions();
		const past = playlist.windows[0];
		if (!past) {
			throw new Error("No past window");
		}
		expect(past.source).toBe("schedule");
		const recorded: RecordedWindow = {
			edited: { at: "2026-11-01T00:00:00.000Z", by: "Example Admin" },
			endsAt: past.endsAt,
			entries: [
				{
					id: "missions:example",
					mapLabel: "Example Map",
					subtitle: "7 waves · Example Map",
					title: "Example Mission",
				},
			],
			key: past.key,
			modifiers: ["glass_cannon"],
			playlistId: "missions",
			startsAt: past.startsAt,
		};
		const answer = rotationAnswer(NOW, DEFAULT_ADMIN_CONFIG, [recorded]);
		const shown = answer.playlists.find((entry) => entry.id === "missions")
			?.windows[0];
		expect(shown?.source).toBe("recorded");
		expect(shown?.entries.map((entry) => entry.title)).toEqual([
			"Example Mission",
		]);
		expect(shown?.modifiers).toEqual(["Glass Cannon"]);
		expect(shown?.edited?.by).toBe("Example Admin");
	});

	test("an edit reorders and swaps a window's missions for the site and the servers", () => {
		const playlist = missions();
		const current = playlist.windows[ROTATION_PAST];
		const next = playlist.windows[ROTATION_PAST + 1];
		if (!(current && next)) {
			throw new Error("No running window");
		}
		const ids = current.entries.map((entry) => entry.id);
		const spare = playlist.pool.find((entry) => !ids.includes(entry.id));
		if (!spare) {
			throw new Error("The pool has no spare mission");
		}
		const wanted = [spare.id, ...ids.slice(1).reverse()];
		const plan = rotationEditPlan(
			{ entryIds: wanted, key: current.key, playlistId: "missions" },
			NOW,
			DEFAULT_ADMIN_CONFIG
		);
		if ("problem" in plan || !plan.entries) {
			throw new Error("The edit was refused");
		}
		expect(plan.endsAt).toBe(current.endsAt);
		const config = {
			...DEFAULT_ADMIN_CONFIG,
			playlistOverrides: {
				[playlistOverrideKey("missions", current.key)]: {
					editedAt: NOW.toISOString(),
					editedBy: "Example Admin",
					entries: plan.entries,
				},
			},
		};
		const state = getPlaylistState("missions", NOW, config);
		expect(state.current.entries.map((entry) => entry.id)).toEqual(wanted);
		// The next window keeps its own picks.
		expect(state.next.entries.map((entry) => entry.id)).toEqual(
			next.entries.map((entry) => entry.id)
		);
		// A server on the first mission loads the second one next.
		const first = state.current.entries[0];
		expect(
			getPlaylistNextMap(
				"missions",
				NOW,
				{ mapId: first?.mapId, popfile: first?.popfile },
				config
			).entry.id
		).toBe(wanted[1] as string);
		const edited = missions(config).windows[ROTATION_PAST];
		expect(edited?.edited?.by).toBe("Example Admin");
		expect(edited?.entries.map((entry) => entry.id)).toEqual(wanted);
	});

	test("an edit keeps to open windows and the playlist's own missions", () => {
		const playlist = missions();
		const past = playlist.windows[0];
		const current = playlist.windows[ROTATION_PAST];
		if (!(past && current)) {
			throw new Error("No windows");
		}
		const ids = current.entries.map((entry) => entry.id);
		const ask = (key: string, entryIds: readonly string[] | null) =>
			rotationEditPlan(
				{ entryIds, key, playlistId: "missions" },
				NOW,
				DEFAULT_ADMIN_CONFIG
			);
		expect(ask(past.key, ids)).toHaveProperty("problem");
		expect(ask(current.key, [])).toHaveProperty("problem");
		expect(ask(current.key, [ids[0] as string, ids[0] as string])).toHaveProperty(
			"problem"
		);
		expect(ask(current.key, ["missions:not-a-mission"])).toHaveProperty(
			"problem"
		);
		expect(ask(current.key, null)).toEqual({
			endsAt: current.endsAt,
			entries: null,
		});
	});

	test("the portal reads the answer back whole", () => {
		const answer = rotationAnswer(NOW, DEFAULT_ADMIN_CONFIG, []);
		expect(parseRotationAnswer(JSON.parse(JSON.stringify(answer)))).toEqual(
			answer
		);
		expect(parseRotationAnswer({ generatedAt: "x", playlists: [{}] })).toBe(
			null
		);
	});
});
