import { describe, expect, test } from "bun:test";

import { halvesOf, lineupTauntOf, propOf } from "./play-taunt";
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

describe("the prop of a taunt", () => {
	test("is a model beside its animation, named in the list", () => {
		const banjo = lobbyTaunt("dueling-banjo") as LobbyTaunt;
		const prop = "/assets/renown/taunts/{class}/dueling-banjo-prop.glb";
		expect(propOf(banjo)).toBe(prop);
		expect(lineupTauntOf("you", banjo).prop).toBe(prop);
	});

	test("is asked for by no other taunt", () => {
		expect(propOf(lobbyTaunt("conga") as LobbyTaunt)).toBeUndefined();
	});
});
