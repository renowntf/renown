import { describe, expect, test } from "bun:test";

import { halvesOf } from "./play-taunt";
import { type LobbyTaunt, lobbyTaunt } from "./taunts";

describe("the halves of a partner taunt", () => {
	const taunt = lobbyTaunt("high-five") as LobbyTaunt;

	test("are two files beside its opening move", () => {
		expect(halvesOf({ ...taunt, halves: { apart: 0.8 } })).toEqual({
			apart: 0.8,
			joiner: {
				file: "/assets/renown/taunts/{class}/high-five-joiner.glb",
				seconds: 0,
			},
			starter: {
				file: "/assets/renown/taunts/{class}/high-five-starter.glb",
				seconds: 0,
			},
		});
	});

	test("are asked for only when the list says they are there", () => {
		expect(halvesOf({ ...taunt, halves: undefined })).toBeNull();
	});
});
