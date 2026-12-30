import { describe, expect, test } from "bun:test";
import {
	sheens,
	type TfClassId,
	type TfClassLoadout,
} from "@renown/game-data";

import { parseItem } from "../cosmetics/parse-cosmetics";
import type { CosmeticItem } from "../cosmetics/types";
import {
	ownItems,
	sheenBoxFor,
	sheenName,
	sheenWord,
} from "./loadout-sheen-rules";

// The sheens a Loadout box offers for the weapon it shows. The catalog is
// the shared one, as the site reads it. Example merc only.

const CATALOG = sheens
	.map((entry) => parseItem(entry))
	.filter((item): item is CosmeticItem => item !== null);
const GREEN = "sheen-mean-green";
const ROD = "sheen-hot-rod";

function box(
	classId: TfClassId,
	tf: "building" | "melee" | "pda" | "primary" | "secondary",
	worn: TfClassLoadout | null = null,
	weaponSheens: Record<string, string> = {},
	owned: readonly string[] = [GREEN, ROD]
) {
	return sheenBoxFor(CATALOG, { owned, weaponSheens }, classId, { tf }, worn);
}

describe("the sheens of a Loadout box", () => {
	test("an empty box is the class's stock weapon", () => {
		const primary = box("soldier", "primary");
		expect(primary?.weapon.id).toBe("rocket-launcher");
		expect(primary?.options.map((item) => item.id)).toEqual([GREEN, ROD]);
		expect(primary?.picked).toBeUndefined();
		expect(box("spy", "secondary", [])?.weapon.id).toBe("revolver");
	});

	test("a box with a TF2 item is that item's weapon, with its own pick", () => {
		const worn: TfClassLoadout = [
			{ defindex: 228, position: "primary", quality: 6 },
		];
		const picks = { "black-box": GREEN, "rocket-launcher": ROD };
		const primary = box("soldier", "primary", worn, picks);
		expect(primary?.weapon.id).toBe("black-box");
		expect(primary?.picked).toBe(GREEN);
	});

	test("nothing is offered that the server would refuse or cover", () => {
		// No sheen owned.
		expect(box("soldier", "primary", null, {}, [])).toBeNull();
		// The Gunboats, a sapper and a build PDA take none.
		const boots: TfClassLoadout = [
			{ defindex: 133, position: "secondary", quality: 6 },
		];
		expect(box("soldier", "secondary", boots)).toBeNull();
		expect(box("spy", "building")).toBeNull();
		expect(box("engineer", "pda")).toBeNull();
		// The merc's own killstreak kit stays.
		const kit: TfClassLoadout = [
			{ defindex: 205, killstreak: 3, position: "primary", quality: 11 },
		];
		expect(box("soldier", "primary", kit)).toBeNull();
	});

	test("a pick for a sheen that is not owned counts as none", () => {
		const picks = { "rocket-launcher": "sheen-team-shine" };
		expect(box("soldier", "primary", null, picks)?.picked).toBeUndefined();
	});

	test("the words: a sheen's short name, and the button", () => {
		expect(CATALOG.map(sheenName)).toContain("Mean Green");
		expect(sheenWord(true)).toBe("Sheen: on");
		expect(sheenWord(false)).toBe("Sheen: off");
	});

	test("a public loadout's cards leave out stock added for a sheen", () => {
		const own = { defindex: 228, position: "primary", quality: 6 } as const;
		const dressed = { ...own, renownSheen: 4 };
		expect(
			ownItems([
				dressed,
				{ defindex: 6, position: "melee", quality: 0, renownSheen: 4 },
			])
		).toEqual([dressed]);
	});
});
