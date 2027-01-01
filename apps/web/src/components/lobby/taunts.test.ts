import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isTouchTaunt } from "@renown/game-data";

import {
	cleanTauntBar,
	EMPTY_TAUNT_BAR,
	lobbyTauntSlots,
	type TauntBarSave,
	tauntBarIds,
	tauntSlotOfKey,
	victoryTaunt,
	withoutTaunt,
	withTauntAt,
	withVictory,
} from "./taunt-bar-slots";
import { tauntClasses } from "./taunt-classes";
import { type TauntSource, tauntOffers } from "./taunt-offers";
import { halvesOf, propOf } from "./play-taunt";
import { LOBBY_TAUNTS, ownsTaunt, TAUNT_SLOTS } from "./taunts";

const PUBLIC = join(import.meta.dir, "../../../public");
const CLASSES = [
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

describe("the taunt list", () => {
	test("only the class taunt is free", () => {
		expect(
			LOBBY_TAUNTS.filter((taunt) => taunt.itemId === undefined).map(
				(taunt) => taunt.id
			)
		).toEqual(["weapon"]);
	});

	test("every other taunt is a Catalog item of its own, named taunt-<id>", () => {
		for (const taunt of LOBBY_TAUNTS) {
			if (taunt.id !== "weapon") {
				expect(taunt.itemId).toBe(`taunt-${taunt.id}`);
			}
		}
		const ids = LOBBY_TAUNTS.map((taunt) => taunt.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	test("a taunt is owned through its own item or the pose it was sold as", () => {
		const laugh = LOBBY_TAUNTS.find((taunt) => taunt.id === "schadenfreude");
		expect(laugh).toBeDefined();
		if (!laugh) {
			return;
		}
		expect(ownsTaunt(laugh, [])).toBe(false);
		expect(ownsTaunt(laugh, ["taunt-schadenfreude"])).toBe(true);
		expect(ownsTaunt(laugh, new Set(["pose-schadenfreude"]))).toBe(true);
		expect(ownsTaunt(laugh, ["pose-high-five"])).toBe(false);
	});

	// A taunt of some classes only (taunts-classes.test.ts has its rules).
	test("a taunt that names its classes names real ones, each once", () => {
		for (const taunt of LOBBY_TAUNTS) {
			const classes: readonly string[] = tauntClasses(taunt);
			expect(classes.length).toBeGreaterThan(0);
			expect(new Set(classes).size).toBe(classes.length);
			const unknown = classes.filter((classId) => !CLASSES.includes(classId));
			expect(unknown).toEqual([]);
		}
	});
});

describe("the bar", () => {
	test("eight slots: the free class taunt first, the rest empty", () => {
		const slots = lobbyTauntSlots();
		expect(slots).toHaveLength(TAUNT_SLOTS);
		expect(slots[0]?.id).toBe("weapon");
		expect(slots.slice(1).every((slot) => slot === null)).toBe(true);
	});

	test("a taunt shows in the next empty slot once it is owned", () => {
		expect(lobbyTauntSlots(["taunt-schadenfreude"])[1]?.id).toBe(
			"schadenfreude"
		);
		expect(lobbyTauntSlots(["pose-schadenfreude"])[1]?.id).toBe(
			"schadenfreude"
		);
		expect(lobbyTauntSlots(new Set(["pose-high-five"]))[1]).toBeNull();
	});

	test("a taunt put in a slot stays there", () => {
		const owned = ["taunt-schadenfreude"];
		const ids = tauntBarIds(owned);
		const save = withTauntAt(ids, EMPTY_TAUNT_BAR, "schadenfreude", 5);
		const after = tauntBarIds(owned, save);
		expect(after[5]).toBe("schadenfreude");
		expect(after[0]).toBe("weapon");
		expect(after[1]).toBeNull();
	});

	test("putting a taunt on a taken slot swaps the two", () => {
		const owned = ["taunt-schadenfreude"];
		const ids = tauntBarIds(owned);
		const save = withTauntAt(ids, EMPTY_TAUNT_BAR, "schadenfreude", 0);
		expect(tauntBarIds(owned, save).slice(0, 2)).toEqual([
			"schadenfreude",
			"weapon",
		]);
	});

	test("a taunt taken off stays off until it is put back", () => {
		const owned = ["taunt-schadenfreude"];
		const off = withoutTaunt(
			tauntBarIds(owned),
			EMPTY_TAUNT_BAR,
			"schadenfreude"
		);
		const bare = tauntBarIds(owned, off);
		expect(bare.includes("schadenfreude")).toBe(false);
		const back = withTauntAt(bare, off, "schadenfreude", 3);
		expect(back.off).toEqual([]);
		expect(tauntBarIds(owned, back)[3]).toBe("schadenfreude");
	});

	test("a taunt put where another stood, from off the bar, takes that one off", () => {
		const owned = ["taunt-schadenfreude"];
		const off = withoutTaunt(
			tauntBarIds(owned),
			EMPTY_TAUNT_BAR,
			"schadenfreude"
		);
		const save = withTauntAt(tauntBarIds(owned, off), off, "schadenfreude", 0);
		const after = tauntBarIds(owned, save);
		expect(after[0]).toBe("schadenfreude");
		expect(after.includes("weapon")).toBe(false);
	});

	test("a saved slot of a taunt the merc no longer owns is empty", () => {
		const save = withTauntAt(
			tauntBarIds(["taunt-schadenfreude"]),
			EMPTY_TAUNT_BAR,
			"schadenfreude",
			4
		);
		expect(tauntBarIds([], save)[4]).toBeNull();
	});

	// A TF2 backpack that is private for now, or taunts still on their way.
	describe("with a saved taunt that cannot be shown now", () => {
		const CONGA = ["taunt-conga"];
		const BOTH = ["taunt-conga", "taunt-schadenfreude"];
		const save: TauntBarSave = { off: [], slots: ["weapon", null, "conga"] };

		test("moving another taunt keeps its slot", () => {
			const moved = withTauntAt(tauntBarIds([], save), save, "weapon", 5);
			const after = tauntBarIds(CONGA, moved);
			expect(after[2]).toBe("conga");
			expect(after[5]).toBe("weapon");
			expect(after[0]).toBeNull();
		});

		test("taking another one off keeps its slot, and that one stays off", () => {
			const off = withoutTaunt(tauntBarIds([], save), save, "weapon");
			const after = tauntBarIds(CONGA, off);
			expect(after[2]).toBe("conga");
			expect(after.includes("weapon")).toBe(false);
		});

		test("a taunt put in its slot takes it, and it is still on the bar", () => {
			const moved = withTauntAt(tauntBarIds([], save), save, "weapon", 2);
			const after = tauntBarIds(CONGA, moved);
			expect(after[2]).toBe("weapon");
			expect(after.filter((id) => id === "conga")).toHaveLength(1);
		});

		test("a new taunt takes an empty slot before the saved one", () => {
			const full: TauntBarSave = { off: [], slots: ["conga", "weapon"] };
			const owned = ["taunt-schadenfreude"];
			const ids = tauntBarIds(owned, full);
			expect(ids.slice(0, 3)).toEqual([null, "weapon", "schadenfreude"]);
			// So nothing else moves with a change, or when the taunt is back.
			const moved = withTauntAt(ids, full, "weapon", 4);
			expect(tauntBarIds(owned, moved)[2]).toBe("schadenfreude");
			expect(tauntBarIds(BOTH, moved).slice(0, 5)).toEqual([
				"conga",
				null,
				"schadenfreude",
				null,
				"weapon",
			]);
		});

		test("one taken off on purpose does not come back", () => {
			const off = withoutTaunt(tauntBarIds(CONGA, save), save, "conga");
			const moved = withTauntAt(tauntBarIds([], off), off, "weapon", 5);
			expect(tauntBarIds(CONGA, moved).includes("conga")).toBe(false);
		});
	});

	test("a save that is not ours is dropped", () => {
		expect(cleanTauntBar(null)).toEqual(EMPTY_TAUNT_BAR);
		expect(cleanTauntBar("weapon")).toEqual(EMPTY_TAUNT_BAR);
		expect(
			cleanTauntBar({
				off: ["weapon", "weapon", 7, "nope"],
				slots: ["nope", "schadenfreude", 3, null, 0, 0, 0, 0, "weapon"],
			})
		).toEqual({
			off: ["weapon"],
			slots: [null, "schadenfreude", null, null, null, null, null, null],
		});
	});
});

describe("the victory pose", () => {
	test("with none chosen it is the class's own taunt", () => {
		expect(victoryTaunt().id).toBe("weapon");
		expect(victoryTaunt(["taunt-schadenfreude"]).id).toBe("weapon");
	});

	test("a chosen taunt is the victory pose while the merc owns it", () => {
		const save = withVictory(EMPTY_TAUNT_BAR, "schadenfreude");
		expect(victoryTaunt(["taunt-schadenfreude"], save).id).toBe(
			"schadenfreude"
		);
		expect(victoryTaunt([], save).id).toBe("weapon");
	});

	test("it survives a move on the bar, and null clears it", () => {
		const owned = ["taunt-schadenfreude"];
		const chosen = withVictory(EMPTY_TAUNT_BAR, "schadenfreude");
		const moved = withTauntAt(tauntBarIds(owned, chosen), chosen, "weapon", 3);
		expect(moved.victory).toBe("schadenfreude");
		const off = withoutTaunt(tauntBarIds(owned, moved), moved, "schadenfreude");
		expect(victoryTaunt(owned, off).id).toBe("schadenfreude");
		expect(withVictory(off, null).victory).toBeUndefined();
		expect(withVictory(off, "nope").victory).toBeUndefined();
		expect(cleanTauntBar({ victory: "schadenfreude" }).victory).toBe(
			"schadenfreude"
		);
	});
});

describe("the shop's shelf", () => {
	const sources = new Map<string, TauntSource>([
		["taunt-schadenfreude", { bars: 36, kind: "bars" }],
	]);

	test("what the merc has comes first", () => {
		const offers = tauntOffers(["taunt-schadenfreude"], sources);
		expect(offers.slice(0, 2).map((offer) => offer.taunt.id)).toEqual([
			"weapon",
			"schadenfreude",
		]);
		expect(offers.slice(0, 2).every((offer) => offer.state === "owned")).toBe(
			true
		);
		expect(offers.slice(2).some((offer) => offer.state === "owned")).toBe(
			false
		);
	});

	test("a Catalog taunt the merc does not have is for sale at its price", () => {
		const laugh = tauntOffers([], sources).find(
			(offer) => offer.taunt.id === "schadenfreude"
		);
		expect(laugh).toEqual(expect.objectContaining({ bars: 36, state: "sale" }));
	});

	test("an earned taunt says how, and one the Catalog lacks is not on the shelf", () => {
		const earned = tauntOffers(
			[],
			new Map<string, TauntSource>([
				["taunt-schadenfreude", { how: "Clear 10 missions", kind: "earned" }],
			])
		).find((offer) => offer.taunt.id === "schadenfreude");
		expect(earned).toEqual(
			expect.objectContaining({ how: "Clear 10 missions", state: "earned" })
		);
		const missing = tauntOffers([]).find(
			(offer) => offer.taunt.id === "schadenfreude"
		);
		expect(missing).toBeUndefined();
	});
});

/** The JSON part of a GLB file. */
function glbJson(file: string): {
	animations?: { extras?: { handsFree?: unknown } }[];
	meshes?: unknown[];
	nodes?: { name?: string }[];
	skins?: { joints: number[] }[];
} {
	const data = readFileSync(file);
	return JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
}

describe("taunt files", () => {
	test("a taunt's file goes by the class, and all nine have a folder", () => {
		for (const taunt of LOBBY_TAUNTS) {
			expect(taunt.file).toContain("{class}");
		}
		for (const classId of CLASSES) {
			const folder = join(PUBLIC, "assets/renown/taunts", classId);
			expect(`${folder}: ${existsSync(folder)}`).toBe(`${folder}: true`);
		}
	});

	// A taunt of every class needs all nine files; a taunt of one class needs
	// its own class's file and no other.
	test("every taunt has its animation for each class it is for", () => {
		for (const taunt of LOBBY_TAUNTS) {
			expect(tauntClasses(taunt).length).toBe(
				taunt.classes ? taunt.classes.length : CLASSES.length
			);
			for (const classId of tauntClasses(taunt)) {
				const file = join(PUBLIC, taunt.file.replace("{class}", classId));
				expect(`${file}: ${existsSync(file)}`).toBe(`${file}: true`);
			}
		}
	});

	test("a taunt with halves touches, and has both for each class", () => {
		for (const taunt of LOBBY_TAUNTS) {
			const halves = halvesOf(taunt);
			if (!halves) {
				continue;
			}
			expect(isTouchTaunt(taunt.id)).toBe(true);
			for (const classId of tauntClasses(taunt)) {
				for (const { file = "" } of [halves.starter, halves.joiner]) {
					const path = join(PUBLIC, file.replace("{class}", classId));
					expect(`${path}: ${existsSync(path)}`).toBe(`${path}: true`);
				}
			}
		}
	});

	test("a file is one animation, no model, and says if it is hands-free", () => {
		for (const taunt of LOBBY_TAUNTS) {
			for (const classId of tauntClasses(taunt)) {
				const doc = glbJson(
					join(PUBLIC, taunt.file.replace("{class}", classId))
				);
				expect(doc.animations).toHaveLength(1);
				expect(doc.meshes ?? []).toHaveLength(0);
				expect(typeof doc.animations?.[0]?.extras?.handsFree).toBe("boolean");
			}
		}
	});

	// It has no animation of its own: the taunt's moves the merc's own bones,
	// and the prop rides the ones of the same names.
	test("a prop is a model for each class, on the merc's own bones", () => {
		const bones = (doc: ReturnType<typeof glbJson>) =>
			(doc.skins ?? []).flatMap(({ joints }) =>
				joints.map((joint) => doc.nodes?.[joint]?.name?.toLowerCase())
			);
		for (const taunt of LOBBY_TAUNTS) {
			const prop = propOf(taunt);
			for (const classId of prop ? tauntClasses(taunt) : []) {
				const doc = glbJson(
					join(PUBLIC, prop?.replace("{class}", classId) ?? "")
				);
				expect(doc.meshes?.length ?? 0).toBeGreaterThan(0);
				expect(doc.animations ?? []).toHaveLength(0);
				const own = bones(
					glbJson(join(PUBLIC, `assets/renown/models/${classId}.glb`))
				);
				expect(bones(doc).some((bone) => own.includes(bone))).toBe(true);
			}
		}
	});

	test("Schadenfreude puts the weapon away on every class, as in TF2", () => {
		for (const classId of CLASSES) {
			const doc = glbJson(
				join(PUBLIC, `assets/renown/taunts/${classId}/laugh.glb`)
			);
			expect(doc.animations?.[0]?.extras?.handsFree).toBe(true);
		}
	});
});

describe("tauntSlotOfKey", () => {
	test("1 to 8 pick a slot, anything else does not", () => {
		expect(tauntSlotOfKey("1")).toBe(0);
		expect(tauntSlotOfKey("8")).toBe(7);
		expect(tauntSlotOfKey("9")).toBeNull();
		expect(tauntSlotOfKey("0")).toBeNull();
		expect(tauntSlotOfKey("g")).toBeNull();
	});
});
