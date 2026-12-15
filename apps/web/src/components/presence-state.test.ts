import { describe, expect, test } from "bun:test";

import {
	NO_PRESENCE,
	presenceAfter,
	presenceBumped,
	presenceInGame,
} from "./presence-state";

describe("the presence pushes", () => {
	test("a join puts the merc in a game and a leave takes them out", () => {
		const joined = presenceAfter(NO_PRESENCE, {
			inGame: true,
			serverId: "missions-01",
		});
		expect(presenceInGame(joined)).toBe(true);
		const left = presenceAfter(joined, {
			inGame: false,
			serverId: "missions-01",
		});
		expect(presenceInGame(left)).toBe(false);
		expect(left.serial).toBe(2);
	});

	test("a move to another server stays in a game whatever the order of the pushes", () => {
		const onFirst = presenceAfter(NO_PRESENCE, {
			inGame: true,
			serverId: "missions-01",
		});
		// The new server reports the merc before the old one says they left.
		const onBoth = presenceAfter(onFirst, {
			inGame: true,
			serverId: "expeditions-01",
		});
		const moved = presenceAfter(onBoth, {
			inGame: false,
			serverId: "missions-01",
		});
		expect(moved.servers).toEqual(["expeditions-01"]);
		expect(presenceInGame(moved)).toBe(true);
	});

	test("a leave from a server never joined changes nothing but the serial", () => {
		const left = presenceAfter(NO_PRESENCE, {
			inGame: false,
			serverId: "missions-01",
		});
		expect(left.servers).toEqual([]);
		expect(left.serial).toBe(1);
	});

	test("a reset keeps the servers and makes every listener ask again", () => {
		const joined = presenceAfter(NO_PRESENCE, {
			inGame: true,
			serverId: "missions-01",
		});
		const reset = presenceBumped(joined);
		expect(reset.servers).toEqual(joined.servers);
		expect(reset.serial).toBe(joined.serial + 1);
	});
});
