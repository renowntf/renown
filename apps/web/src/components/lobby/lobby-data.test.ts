import { describe, expect, test } from "bun:test";

import type { LineupOpenSlot } from "../squad/lineup-types";
import { lobbyOpenPlaces, soloMerc } from "./lobby-data";

const empty = (count: number): LineupOpenSlot[] =>
	Array.from({ length: count }, (_, index) => ({ key: `empty:${index}` }));
const invite = (name: string): LineupOpenSlot => ({
	key: `pending:${name}`,
	note: name,
	pending: true,
});

describe("lobbyOpenPlaces", () => {
	test("alone, you stand between two places to invite into", () => {
		expect(lobbyOpenPlaces(empty(5), 1).map((place) => place.key)).toEqual([
			"empty:0",
			"empty:1",
		]);
	});

	test("a party keeps one place to invite into, not a row of outlines", () => {
		expect(lobbyOpenPlaces(empty(3), 3)).toHaveLength(1);
		expect(lobbyOpenPlaces(empty(1), 5)).toHaveLength(1);
	});

	test("a full party shows no empty place", () => {
		expect(lobbyOpenPlaces([], 6)).toEqual([]);
	});

	test("every invite still out keeps its place, before the empty ones", () => {
		const places = lobbyOpenPlaces(
			[...empty(2), invite("Heavy"), invite("Medic")],
			2
		);
		expect(places.map((place) => place.key)).toEqual([
			"pending:Heavy",
			"pending:Medic",
			"empty:0",
		]);
	});
});

describe("soloMerc", () => {
	test("a guest sees a stock Heavy holding their place", () => {
		expect(soloMerc(null)).toMatchObject({ classId: "heavy", you: true });
	});

	test("a signed-in merc stands under their own name", () => {
		expect(soloMerc({ image: null, name: "Jane" })).toMatchObject({
			displayName: "Jane",
			you: true,
		});
	});
});
