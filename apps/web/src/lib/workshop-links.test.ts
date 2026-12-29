import { beforeAll, describe, expect, test } from "bun:test";
import { newPlayerMission, PLAYER_MISSION_ID } from "@renown/game-data";

import type * as SharedModule from "./shared-mission";
import {
	missionEditHref,
	newMissionId,
	sharedMissionHref,
} from "./workshop-links";

// The addresses of the Mission workshop, and what a shared one answers.

let shared: typeof SharedModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	shared = await import("./shared-mission");
});

describe("a mission's addresses", () => {
	test("every new id is one the API takes, and no two are the same", () => {
		const ids = Array.from({ length: 500 }, newMissionId);
		for (const id of ids) {
			expect(id).toMatch(PLAYER_MISSION_ID);
		}
		expect(new Set(ids).size).toBe(ids.length);
	});

	test("one page for everyone and one for the maker", () => {
		expect(sharedMissionHref("abcdefghij12")).toBe("/workshop/abcdefghij12");
		expect(missionEditHref("abcdefghij12")).toBe("/workshop/edit/abcdefghij12");
	});
});

describe("what the API says about an address", () => {
	const body = {
		id: "abcdefghij12",
		maker: { name: "Example Gray", steamId: null },
		mission: { ...newPlayerMission(), title: "Two Cities" },
		sharedAt: "2026-12-01T12:00:00.000Z",
	};

	test("a mission that is not shared is told apart from no answer", () => {
		expect(shared.readSharedAnswer(200, body)).toEqual(body);
		expect(shared.readSharedAnswer(404, { error: "No such mission" })).toBe(
			shared.NO_SUCH_MISSION
		);
		for (const status of [429, 500, 503]) {
			expect(shared.readSharedAnswer(status, body)).toBeNull();
		}
		expect(shared.readSharedAnswer(200, { error: "?" })).toBeNull();
	});
});
