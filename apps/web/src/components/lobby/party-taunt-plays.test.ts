import { describe, expect, test } from "bun:test";
import {
	COSMETIC_CATALOG,
	isPartnerTaunt,
	TAUNT_ALSO_WITH,
} from "@renown/game-data";

import { parseMe } from "../cosmetics/parse-cosmetics";
import { tauntsOwned } from "../cosmetics/types";
import { heardTaunt } from "./party-taunt-plays";
import { CLASS_TAUNT, LOBBY_TAUNTS } from "./taunts";
import { parseVictoryAnswer, squadVictoryTaunt } from "./victory-answer";

// Taunts heard from the party, a squad's victory poses, and the taunts a merc
// has in TF2. Example data only.

const YOU = { classId: "heavy", steamId: "76561198000009001" };
const MATE = "76561198000009002";
const THIRD = "76561198000009003";

describe("the lobby's list and the Catalog", () => {
	test("say the same of every taunt", () => {
		const items = new Map(
			COSMETIC_CATALOG.filter((item) => item.kind === "taunt").map((item) => [
				item.id,
				item,
			])
		);
		const sold = LOBBY_TAUNTS.filter((taunt) => taunt.itemId);
		expect(sold.map((taunt) => taunt.itemId ?? "").sort()).toEqual(
			[...items.keys()].sort()
		);
		for (const taunt of sold) {
			const item = items.get(taunt.itemId ?? "");
			expect([...(item?.classes ?? [])].sort()).toEqual(
				[...(taunt.classes ?? [])].sort()
			);
			expect(isPartnerTaunt(taunt.id)).toBe(taunt.reach === "partner");
			expect(TAUNT_ALSO_WITH[taunt.id] ?? []).toEqual([
				...(taunt.alsoWith ?? []),
			]);
		}
	});
});

describe("a taunt heard from the party", () => {
	test("plays on its merc, and a partner taunt can be joined", () => {
		expect(heardTaunt({ steamId: MATE, tauntId: "conga" }, YOU)).toMatchObject({
			joinable: true,
			mercs: [MATE],
		});
		expect(
			heardTaunt({ steamId: MATE, tauntId: "schadenfreude" }, YOU)
		).toMatchObject({ joinable: false, mercs: [MATE] });
	});

	test("your own already plays, until somebody joins it", () => {
		expect(heardTaunt({ steamId: YOU.steamId, tauntId: "conga" }, YOU)).toBe(
			null
		);
		expect(
			heardTaunt({ steamId: MATE, tauntId: "conga", with: YOU.steamId }, YOU)
		).toMatchObject({ joinable: false, mercs: [YOU.steamId, MATE] });
		expect(
			heardTaunt({ steamId: MATE, tauntId: "conga", with: THIRD }, YOU)?.mercs
		).toEqual([THIRD, MATE]);
	});
});

describe("the squad's victory poses", () => {
	test("keep only taunts there are", () => {
		const poses = parseVictoryAnswer({
			taunts: { [MATE]: "conga", [THIRD]: "made-up" },
		});
		expect([...poses]).toEqual([[MATE, "conga"]]);
		expect(parseVictoryAnswer(null).size).toBe(0);
	});

	test("are the class's own without a choice, or when the class cannot do it", () => {
		expect(squadVictoryTaunt("conga", "heavy").id).toBe("conga");
		expect(squadVictoryTaunt(undefined, "heavy")).toBe(CLASS_TAUNT);
		expect(squadVictoryTaunt("boston-breakdance", "heavy")).toBe(CLASS_TAUNT);
	});
});

describe("taunts a merc has", () => {
	test("are those bought and those in the TF2 backpack", () => {
		const me = parseMe({
			bars: 0,
			owned: ["taunt-conga"],
			steamTaunts: ["taunt-schadenfreude", 4],
		});
		const owned = tauntsOwned(me);
		expect(owned.includes("taunt-conga")).toBe(true);
		expect(owned.includes("taunt-schadenfreude")).toBe(true);
	});
});
