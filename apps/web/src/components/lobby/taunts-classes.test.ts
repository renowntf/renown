// The rules for a taunt that only some classes have (taunts.ts `classes`).
// The list itself, the bar and the shop for taunts of every class, and the
// taunt files are in taunts.test.ts.

import { describe, expect, test } from "bun:test";
import type { TfClassId } from "@renown/game-data";

import {
	EMPTY_TAUNT_BAR,
	lobbyTauntSlots,
	type TauntBarSave,
	tauntBarIds,
	victoryTaunt,
	withVictory,
} from "./taunt-bar-slots";
import {
	tauntClasses,
	tauntClassLine,
	tauntClassNames,
	tauntFitsClass,
	tauntReachLabel,
} from "./taunt-classes";
import { type TauntSource, tauntOffers } from "./taunt-offers";
import { LOBBY_TAUNTS, type LobbyTaunt, TAUNT_SLOTS } from "./taunts";

const CLASSES: TfClassId[] = [
	"demoman",
	"engineer",
	"heavy",
	"medic",
	"pyro",
	"scout",
	"sniper",
	"soldier",
	"spy",
];

// No taunt of one class is listed yet: their files are still to be exported.
// Until then the rules for them are tried on a shelf with one made up for
// the Heavy, standing ahead of Schadenfreude.
const POSEDOWN: LobbyTaunt = {
	classes: ["heavy"],
	file: "/assets/renown/taunts/{class}/posedown.glb",
	id: "posedown",
	itemId: "taunt-posedown",
	line: "Flex for the people.",
	name: "The Proletariat Posedown",
	reach: "class",
	seconds: 0,
};
// The class taunt, a made-up Heavy taunt, and Schadenfreude (all nine), so the
// tests do not move when the real list grows.
const SHELF: readonly LobbyTaunt[] = [
	...LOBBY_TAUNTS.slice(0, 1),
	POSEDOWN,
	...LOBBY_TAUNTS.slice(1, 2),
];
const OWNED = ["taunt-posedown", "taunt-schadenfreude"];

/** The ids the bar shows a merc of a class, slot by slot. */
function bar(
	classId: string | null,
	save: TauntBarSave = EMPTY_TAUNT_BAR,
	owned: readonly string[] = OWNED
): readonly (string | null)[] {
	return lobbyTauntSlots(owned, save, classId, SHELF).map(
		(taunt) => taunt?.id ?? null
	);
}

describe("who a taunt is for", () => {
	test("a taunt that names no classes is for all nine", () => {
		for (const taunt of LOBBY_TAUNTS.filter((entry) => !entry.classes)) {
			expect([...tauntClasses(taunt)].sort()).toEqual(CLASSES);
			for (const classId of CLASSES) {
				expect(tauntFitsClass(taunt, classId)).toBe(true);
			}
		}
	});

	test("a taunt of one class is for it, in any spelling the lineup has", () => {
		expect(tauntClasses(POSEDOWN)).toEqual(["heavy"]);
		expect(tauntFitsClass(POSEDOWN, "heavy")).toBe(true);
		expect(tauntFitsClass(POSEDOWN, "Heavy")).toBe(true);
		expect(tauntFitsClass(POSEDOWN, "heavyweapons")).toBe(true);
		for (const classId of CLASSES.filter((entry) => entry !== "heavy")) {
			expect(tauntFitsClass(POSEDOWN, classId)).toBe(false);
		}
		expect(tauntFitsClass(POSEDOWN, "Demoman")).toBe(false);
	});

	test("no class, or one we do not know, holds nothing back", () => {
		expect(tauntFitsClass(POSEDOWN, null)).toBe(true);
		expect(tauntFitsClass(POSEDOWN, undefined)).toBe(true);
		expect(tauntFitsClass(POSEDOWN, "")).toBe(true);
		expect(tauntFitsClass(POSEDOWN, "sentry buster")).toBe(true);
	});
});

describe("a taunt of one class on the bar", () => {
	test("the bar shows it to its class, and an empty slot to the others", () => {
		const all = ["weapon", "posedown", "schadenfreude"];
		expect(bar("heavy")).toHaveLength(TAUNT_SLOTS);
		expect(bar("heavy").slice(0, 3)).toEqual(all);
		expect(bar("soldier")).toHaveLength(TAUNT_SLOTS);
		expect(bar("soldier").slice(0, 3)).toEqual([
			"weapon",
			null,
			"schadenfreude",
		]);
		// A merc whose class is not known sees every taunt.
		expect(bar(null).slice(0, 3)).toEqual(all);
		expect(bar("sentry buster").slice(0, 3)).toEqual(all);
	});

	test("it keeps its saved place while the merc plays another class", () => {
		const save: TauntBarSave = {
			off: [],
			slots: [null, null, null, null, null, null, "posedown", "weapon"],
		};
		// The saved places do not go by the class: the shop moves taunts by
		// them, so a Scout can still give the Heavy's taunt a slot.
		expect(tauntBarIds(OWNED, save, SHELF)[6]).toBe("posedown");
		const asScout = bar("scout", save);
		expect(asScout[6]).toBeNull();
		expect(asScout[7]).toBe("weapon");
		// Schadenfreude, placed nowhere, takes the first empty slot, never the
		// one the Heavy's taunt holds.
		expect(asScout.indexOf("schadenfreude")).toBe(0);
		expect(asScout.slice(1, 6).every((id) => id === null)).toBe(true);
		// Back on the Heavy it stands where it was put.
		expect(bar("heavy", save)[6]).toBe("posedown");
	});

	test("its own class does not have it on the bar without owning it", () => {
		expect(
			bar("heavy", EMPTY_TAUNT_BAR, ["taunt-schadenfreude"]).slice(0, 3)
		).toEqual(["weapon", "schadenfreude", null]);
	});
});

describe("a taunt of one class as the victory pose", () => {
	test("it gives way to the class's own taunt on another class", () => {
		// The save is the same for every class: the choice is kept, and the
		// Heavy has it again after a run as the Medic.
		const save: TauntBarSave = { ...EMPTY_TAUNT_BAR, victory: "posedown" };
		expect(victoryTaunt(OWNED, save, "heavy", SHELF).id).toBe("posedown");
		expect(victoryTaunt(OWNED, save, "medic", SHELF).id).toBe("weapon");
		expect(victoryTaunt(OWNED, save, "heavy", SHELF).id).toBe("posedown");
		expect(victoryTaunt(OWNED, save, null, SHELF).id).toBe("posedown");
		expect(victoryTaunt([], save, "heavy", SHELF).id).toBe("weapon");
	});

	test("the taunt it gives way to is one every class has", () => {
		expect(LOBBY_TAUNTS[0]?.id).toBe("weapon");
		expect(LOBBY_TAUNTS[0]?.classes).toBeUndefined();
	});

	test("a taunt of every class is the victory pose on every class", () => {
		const save = withVictory(EMPTY_TAUNT_BAR, "schadenfreude");
		for (const classId of CLASSES) {
			expect(victoryTaunt(OWNED, save, classId).id).toBe("schadenfreude");
		}
	});
});

describe("a taunt of one class in the shop", () => {
	const sources = new Map<string, TauntSource>([
		["taunt-posedown", { kind: "metal", scrap: 60 }],
		["taunt-schadenfreude", { kind: "metal", scrap: 36 }],
	]);
	const posedown = (classId: string | null, owned: readonly string[] = []) =>
		tauntOffers(owned, sources, classId, SHELF).find(
			(offer) => offer.taunt.id === "posedown"
		);

	test("every class can buy and own it; only its class can play it", () => {
		expect(posedown("soldier")).toEqual(
			expect.objectContaining({ playable: false, scrap: 60, state: "sale" })
		);
		expect(posedown("heavy")).toEqual(
			expect.objectContaining({ playable: true, scrap: 60, state: "sale" })
		);
		expect(posedown(null)?.playable).toBe(true);
		expect(posedown("soldier", OWNED)).toEqual(
			expect.objectContaining({ playable: false, state: "owned" })
		);
	});

	test("the class moves nothing on the shelf, and every other taunt plays", () => {
		const forSoldier = tauntOffers([], sources, "soldier", SHELF);
		expect(forSoldier.map((offer) => offer.taunt.id)).toEqual(
			tauntOffers([], sources, null, SHELF).map((offer) => offer.taunt.id)
		);
		const held = forSoldier.filter((offer) => !offer.playable);
		expect(held.map((offer) => offer.taunt.id)).toEqual(["posedown"]);
		expect(tauntOffers().every((offer) => offer.playable)).toBe(true);
	});

	test("its tag and its sentence name its class", () => {
		expect(tauntReachLabel(POSEDOWN)).toBe("Heavy only");
		expect(tauntClassNames(POSEDOWN)).toBe("the Heavy");
		expect(tauntClassLine(POSEDOWN)).toBe("Only the Heavy can play this one.");
		const shared: LobbyTaunt = { ...POSEDOWN, classes: ["heavy", "medic"] };
		expect(tauntReachLabel(shared)).toBe("Heavy and Medic only");
		expect(tauntClassLine(shared)).toBe(
			"Only the Heavy and the Medic can play this one."
		);
		const three: LobbyTaunt = { ...shared, classes: ["scout", "pyro", "spy"] };
		expect(tauntReachLabel(three)).toBe("Scout, Pyro and Spy only");
	});

	test("a taunt of every class keeps its own tag and has no such sentence", () => {
		const tags = new Map(
			LOBBY_TAUNTS.map((taunt) => [taunt.id, tauntReachLabel(taunt)])
		);
		expect(tags.get("weapon")).toBe("Class taunt");
		expect(tags.get("schadenfreude")).toBe("All class");
		for (const taunt of LOBBY_TAUNTS.filter((entry) => !entry.classes)) {
			expect(tauntClassNames(taunt)).toBeNull();
			expect(tauntClassLine(taunt)).toBeNull();
		}
	});
});
