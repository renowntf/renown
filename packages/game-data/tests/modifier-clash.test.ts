import { describe, expect, test } from "bun:test";

import {
	getPlaylistStates,
	isModifierId,
	MODIFIER_CLASH_GROUPS,
	MODIFIERS,
	modifiersClash,
	modifiersForServer,
	NAMED_BY_SERVER_MODIFIERS,
	offeredPoolEntries,
	PLAYLIST_IDS,
	possibleModifiers,
} from "../src/index";
import {
	BLITZ_MODIFIER_POOL,
	ELITE_MODIFIER_POOL,
	EXPEDITIONS_MODIFIER_POOL,
	pickModifiers,
} from "../src/playlist-pools";

const DAY = 86_400_000;
const START = Date.parse("2026-12-29T12:00:00.000Z");

describe("modifiers that clash", () => {
	test("the pairs that decide the same thing clash, both ways round", () => {
		for (const [first, second] of [
			["instant_respawn", "hardcore"],
			["instant_respawn", "no_respawn"],
			["hardcore", "no_respawn"],
		] as const) {
			expect(modifiersClash(first, second)).toBe(true);
			expect(modifiersClash(second, first)).toBe(true);
		}
		expect(modifiersClash("crits_only", "glass_cannon")).toBe(false);
		expect(modifiersClash("fog", "fast_hands")).toBe(false);
		expect(modifiersClash("hardcore", "hardcore")).toBe(false);
	});

	test("every group names real modifiers", () => {
		for (const { ids } of MODIFIER_CLASH_GROUPS) {
			expect(ids.every(isModifierId)).toBe(true);
		}
	});

	test("a roll skips a modifier that clashes with one it already has", () => {
		for (let index = 0; index < 12; index++) {
			const picked = pickModifiers(
				["hardcore", "instant_respawn", "no_respawn", "fog"],
				index,
				2
			);
			expect(picked).toHaveLength(2);
			expect(picked).toContain("fog");
		}
	});

	test("no window runs two that clash", () => {
		for (let day = 0; day < 200; day++) {
			for (const state of getPlaylistStates(new Date(START + day * DAY))) {
				const ids = state.current.modifiers;
				expect(
					ids.some((id) => ids.some((other) => modifiersClash(id, other))),
					`${state.playlist.id}: ${ids.join(", ")}`
				).toBe(false);
			}
		}
	});
});

describe("the new modifiers of #195", () => {
	test("each has a playlist that rolls it", () => {
		const possible = possibleModifiers(PLAYLIST_IDS).map(
			(entry) => entry.modifier.id
		);
		for (const id of NAMED_BY_SERVER_MODIFIERS) {
			expect(MODIFIERS.some((entry) => entry.id === id)).toBe(true);
			expect(possible).toContain(id);
		}
	});

	test("every pool rolls each of its entries, windows picked as they run", () => {
		for (const { count, indexes, pool } of [
			{ count: 1, indexes: (n: number) => n, pool: BLITZ_MODIFIER_POOL },
			// Expeditions roll on odd days only.
			{
				count: 1,
				indexes: (n: number) => n * 2 + 1,
				pool: EXPEDITIONS_MODIFIER_POOL,
			},
			{ count: 2, indexes: (n: number) => n, pool: ELITE_MODIFIER_POOL },
		]) {
			const offered = offeredPoolEntries(pool);
			const seen = new Set<string>();
			for (let n = 0; n < offered.length; n++) {
				for (const id of pickModifiers(pool, indexes(n), count)) {
					seen.add(id);
				}
			}
			expect([...seen].sort()).toEqual([...offered].sort());
		}
	});
});

describe("modifiers a server can run", () => {
	const rolled = ["glass_cannon", "fog"] as const;

	test("an older plugin names none, so it gets none of the new ones", () => {
		expect(modifiersForServer(rolled, undefined)).toEqual(["glass_cannon"]);
		expect(modifiersForServer(rolled, "")).toEqual(["glass_cannon"]);
		expect(modifiersForServer(rolled, "crits_only")).toEqual(["glass_cannon"]);
	});

	test("a server that names it gets it", () => {
		expect(modifiersForServer(rolled, "glass_cannon,fog")).toEqual([
			"glass_cannon",
			"fog",
		]);
	});

	test("older modifiers never need a name", () => {
		expect(modifiersForServer(["x10", "wild_magic"], "fog")).toEqual([
			"x10",
			"wild_magic",
		]);
	});
});
