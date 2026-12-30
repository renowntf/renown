import { beforeEach, describe, expect, test } from "bun:test";
import { parseRotationAnswer, type RotationAnswer } from "@renown/game-data";

import {
	admin,
	database,
	mod,
	request,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";

// After the harness: the store reads the environment the harness sets.
const { forgetRecordedWindows } = await import("./playlist-rotation-store");

// The admin rotation page: past, running and coming playlist windows, and
// staff edits that the site and the game servers follow. Example data only.

useChatRoutes();
beforeEach(() => forgetRecordedWindows());

async function rotations(): Promise<RotationAnswer> {
	const response = await request("/api/renown/admin/rotations");
	expect(response.status).toBe(200);
	const answer = parseRotationAnswer(await response.json());
	if (!answer) {
		throw new Error("The rotation answer has the wrong shape");
	}
	return answer;
}

function missionsOf(answer: RotationAnswer) {
	const playlist = answer.playlists.find((entry) => entry.id === "missions");
	const current = playlist?.windows.find((window) => window.when === "current");
	if (!(playlist && current)) {
		throw new Error("Missions has no running window");
	}
	return { current, playlist };
}

async function servedMissions(): Promise<string[]> {
	const response = await request("/api/renown/playlists");
	const body = (await response.json()) as {
		playlists: {
			current: { entries: { id: string }[] };
			playlist: { id: string };
		}[];
	};
	return (
		body.playlists
			.find((state) => state.playlist.id === "missions")
			?.current.entries.map((entry) => entry.id) ?? []
	);
}

describe("Admin portal: playlist rotations", () => {
	test("only an admin opens the rotations", async () => {
		expect((await request("/api/renown/admin/rotations")).status).toBe(403);
		signIn(mod, "mod");
		expect((await request("/api/renown/admin/rotations")).status).toBe(403);
		const edit = await send("POST", "/api/renown/admin/rotations", {
			entryIds: null,
			key: "x",
			playlistId: "missions",
		});
		expect(edit.response.status).toBe(403);
	});

	test("an admin swaps and reorders the running window, and the site follows", async () => {
		signIn(admin, "admin");
		const { current, playlist } = missionsOf(await rotations());
		// Reading the page records the running windows.
		expect(
			database
				.documents("renown_playlist_history")
				.some((row) => row._id === `missions@${current.key}`)
		).toBe(true);
		const ids = current.entries.map((entry) => entry.id);
		expect(await servedMissions()).toEqual(ids);
		const spare = playlist.pool.find((entry) => !ids.includes(entry.id));
		if (!spare) {
			throw new Error("No spare mission in the pool");
		}
		const wanted = [...ids.slice(1).reverse(), spare.id];
		const saved = await send("POST", "/api/renown/admin/rotations", {
			entryIds: wanted,
			key: current.key,
			playlistId: "missions",
		});
		expect(saved.response.status).toBe(200);
		const after = missionsOf(parseRotationAnswer(saved.data) as RotationAnswer);
		expect(after.current.entries.map((entry) => entry.id)).toEqual(wanted);
		expect(after.current.edited?.by).toBe(admin.name);
		expect(await servedMissions()).toEqual(wanted);
		// The admin config never carries the edits back.
		const config = await request("/api/renown/admin/config");
		expect(await config.json()).not.toHaveProperty("playlistOverrides");

		const reset = await send("POST", "/api/renown/admin/rotations", {
			entryIds: null,
			key: current.key,
			playlistId: "missions",
		});
		expect(reset.response.status).toBe(200);
		expect(await servedMissions()).toEqual(ids);
	});

	test("a page left open does not overwrite a change made since", async () => {
		signIn(admin, "admin");
		const { current } = missionsOf(await rotations());
		const ids = current.entries.map((entry) => entry.id);
		const wanted = [...ids].reverse();
		const edit = (entryIds: string[], expected: string[]) =>
			send("POST", "/api/renown/admin/rotations", {
				entryIds,
				expected,
				key: current.key,
				playlistId: "missions",
			});
		expect((await edit(wanted, ids)).response.status).toBe(200);
		// The other page still shows the first order.
		const late = await edit(ids.slice(1), ids);
		expect(late.response.status).toBe(409);
		expect(await servedMissions()).toEqual(wanted);
		expect((await edit(ids, wanted)).response.status).toBe(200);
		expect(await servedMissions()).toEqual(ids);
	});

	test("a window that ran or a mission from outside the pool is refused", async () => {
		signIn(admin, "admin");
		const { current, playlist } = missionsOf(await rotations());
		const past = playlist.windows.find((window) => window.when === "past");
		const ids = current.entries.map((entry) => entry.id);
		const old = await send("POST", "/api/renown/admin/rotations", {
			entryIds: ids,
			key: past?.key,
			playlistId: "missions",
		});
		expect(old.response.status).toBe(400);
		const stranger = await send("POST", "/api/renown/admin/rotations", {
			entryIds: ["missions:not-a-mission"],
			key: current.key,
			playlistId: "missions",
		});
		expect(stranger.response.status).toBe(400);
		expect(await servedMissions()).toEqual(ids);
	});
});
