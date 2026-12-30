import { describe, expect, test } from "bun:test";

import { parseGateAnswer, parseSeedServers } from "./parse-play-seed";

const SERVER = {
	connectAddress: "203.0.113.7:27015",
	id: "s1",
	label: "Expedition 1",
	mapId: "mvm_decoy",
	maxPlayers: 10,
	members: [{ displayName: "Merc", status: "playing" }],
	mission: "",
	mode: "expedition",
	players: 4,
};

describe("the gate in a page's first HTML", () => {
	test("needs both facts", () => {
		expect(parseGateAnswer({ me: null, open: true, recruits: 82 })).toEqual({
			open: true,
			recruits: 82,
		});
		expect(parseGateAnswer({ open: true })).toBeNull();
		expect(parseGateAnswer({ open: "yes", recruits: 1 })).toBeNull();
		expect(parseGateAnswer(null)).toBeNull();
	});
});

describe("the live servers in a page's first HTML", () => {
	test("carry no address to join and no merc's name", () => {
		const [server] = parseSeedServers({ servers: [SERVER] }) ?? [];
		expect(server?.players).toBe(4);
		expect(server?.connectAddress).toBeNull();
		expect(server?.members).toEqual([]);
	});

	test("a broken server is left out; a broken answer is no answer", () => {
		expect(parseSeedServers({ servers: [{ id: "s2" }, null] })).toEqual([]);
		expect(parseSeedServers({})).toBeNull();
		expect(parseSeedServers("down")).toBeNull();
	});
});
