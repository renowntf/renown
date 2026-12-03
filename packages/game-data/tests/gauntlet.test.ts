import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import {
	GAUNTLET_PERKS,
	gauntletBossWavesCleared,
	gauntletDrawer,
	gauntletOfferQuality,
	gauntletPerkById,
	gauntletPerkFits,
	gauntletPerkLabel,
	gauntletRollSeed,
	gauntletRunXp,
	gauntletStars,
	isGauntletBossWave,
	rollGauntletOffer,
	withGauntletPerk,
} from "../src/index";

const ICONS = join(
	import.meta.dir,
	"../../../apps/web/public/assets/renown/upgrades"
);

describe("Gauntlet perk catalog", () => {
	test("has the decided ids by quality, with their max levels", () => {
		const ids = (quality: string) =>
			GAUNTLET_PERKS.filter((entry) => entry.quality === quality).map(
				(entry) => entry.id
			);
		expect(ids("unique")).toEqual([
			"quick_hands",
			"sandbag_plating",
			"steady_aim",
			"fleet_foot",
			"deep_pockets",
			"field_medic",
			"thick_skin",
			"scrap_collector",
		]);
		expect(ids("strange")).toEqual([
			"bloodthirst",
			"rapid_fire",
			"second_wind",
			"giant_slayer",
			"overheal",
			"scavenger",
		]);
		expect(ids("unusual")).toEqual([
			"glass_cannon",
			"spare_part",
			"killing_spree",
			"phoenix",
		]);
		for (const entry of GAUNTLET_PERKS) {
			const max = { strange: 2, unique: 3, unusual: 1 }[entry.quality];
			expect(entry.maxLevel).toBe(max);
		}
	});

	test("carries the decided numbers per level", () => {
		const numbers = Object.fromEntries(
			GAUNTLET_PERKS.map((entry) => [entry.id, entry.numbers])
		);
		expect(numbers).toEqual({
			bloodthirst: [12],
			deep_pockets: [25],
			field_medic: [30],
			fleet_foot: [7],
			giant_slayer: [20],
			glass_cannon: [35, 30],
			killing_spree: [3, 5, 5],
			overheal: [40],
			phoenix: [250, 10, 50],
			quick_hands: [15],
			rapid_fire: [10],
			sandbag_plating: [25],
			scavenger: [30],
			scrap_collector: [20],
			second_wind: [1, 2],
			spare_part: [1],
			steady_aim: [8],
			thick_skin: [7],
		});
		expect(gauntletPerkById("glass_cannon")?.lines).toEqual([
			{ kind: "up", text: "+35% damage" },
			{ kind: "down", text: "-30% max health" },
		]);
	});

	test("every perk has an icon on the site, lines, and fits every class", () => {
		for (const entry of GAUNTLET_PERKS) {
			expect(existsSync(join(ICONS, `${entry.icon}.webp`))).toBe(true);
			expect(entry.lines.length).toBeGreaterThan(0);
			expect(entry.lines[0]?.kind).toBe("up");
			expect(entry.classes).toBeNull();
		}
		expect(new Set(GAUNTLET_PERKS.map((entry) => entry.id)).size).toBe(
			GAUNTLET_PERKS.length
		);
	});

	test("labels a level the way the chat line shows it", () => {
		expect(gauntletPerkLabel("rapid_fire", 2)).toBe("Rapid Fire II");
		expect(gauntletPerkLabel("quick_hands", 3)).toBe("Quick Hands III");
		expect(gauntletPerkLabel("phoenix", 1)).toBe("Phoenix");
		expect(gauntletPerkLabel("nope", 1)).toBe("nope");
	});

	test("a class-specific perk fits only its class", () => {
		const medicOnly = { classes: ["medic"] as const };
		expect(gauntletPerkFits(medicOnly, "medic")).toBe(true);
		expect(gauntletPerkFits(medicOnly, "scout")).toBe(false);
		expect(gauntletPerkFits(medicOnly, null)).toBe(false);
		expect(gauntletPerkFits({ classes: null }, null)).toBe(true);
	});

	test("taking a perk adds a level up to its max", () => {
		let build = {};
		for (let step = 0; step < 5; step++) {
			build = withGauntletPerk(build, "rapid_fire");
		}
		expect(build).toEqual({ rapid_fire: 2 });
		expect(withGauntletPerk(build, "unknown")).toBe(build);
	});
});

describe("Gauntlet offer roll", () => {
	test("is pinned: the same seeds and draws as the plugin", () => {
		// Fixed values; the plugin's parity fixture checks the same steps.
		expect(gauntletRollSeed("", 0, 0)).toBe(gauntletRollSeed("", 0, 0));
		const seed = gauntletRollSeed("srv1:run42", 7, 123_456_789);
		expect(seed).toBe(GOLDEN_SEED);
		const draw = gauntletDrawer(seed);
		expect([draw(100), draw(100), draw(100), draw(18)]).toEqual(GOLDEN_DRAWS);
		expect(
			rollGauntletOffer("srv1:run42", 7, 123_456_789, {}, "soldier")
		).toEqual(GOLDEN_OFFER);
	});

	test("draws stay within unsigned 32-bit math", () => {
		for (let index = 0; index < 500; index++) {
			const seed = gauntletRollSeed(
				`run-${index}`,
				index % 40,
				4_294_967_295 - index
			);
			expect(Number.isInteger(seed)).toBe(true);
			expect(seed).toBeGreaterThan(0);
			expect(seed).toBeLessThanOrEqual(0xff_ff_ff_ff);
			const draw = gauntletDrawer(seed);
			for (let step = 0; step < 6; step++) {
				const value = draw(7);
				expect(value).toBeGreaterThanOrEqual(0);
				expect(value).toBeLessThan(7);
			}
		}
	});

	test("is the same for the same run, wave and merc, and varies otherwise", () => {
		const first = rollGauntletOffer("run-a", 4, 1001, {}, "scout");
		expect(rollGauntletOffer("run-a", 4, 1001, {}, "scout")).toEqual(first);
		const others = new Set(
			Array.from({ length: 30 }, (_, merc) =>
				rollGauntletOffer("run-a", 4, merc, {}, "scout").join(",")
			)
		);
		expect(others.size).toBeGreaterThan(10);
	});

	test("offers 3 different perks, Unique only on waves 1 to 3", () => {
		for (let index = 0; index < 300; index++) {
			const wave = 1 + (index % 3);
			const offer = rollGauntletOffer(`run-${index}`, wave, index, {}, "heavy");
			expect(offer).toHaveLength(3);
			expect(new Set(offer).size).toBe(3);
			for (const id of offer) {
				expect(gauntletPerkById(id)?.quality).toBe("unique");
			}
		}
	});

	test("rolls the decided rarity by wave", () => {
		expect(gauntletOfferQuality(3, 0)).toBe("unique");
		expect(gauntletOfferQuality(4, 24)).toBe("strange");
		expect(gauntletOfferQuality(4, 25)).toBe("unique");
		expect(gauntletOfferQuality(7, 0)).toBe("strange");
		expect(gauntletOfferQuality(8, 9)).toBe("unusual");
		expect(gauntletOfferQuality(8, 10)).toBe("strange");
		expect(gauntletOfferQuality(8, 34)).toBe("strange");
		expect(gauntletOfferQuality(8, 35)).toBe("unique");
		// Over many rolls from wave 8 (no boss), about 10% Unusual, 25% Strange.
		const counts = { strange: 0, unique: 0, unusual: 0 };
		for (let index = 0; index < 3000; index++) {
			for (const id of rollGauntletOffer(`r${index}`, 8, index, {}, "pyro")) {
				const quality = gauntletPerkById(id)?.quality ?? "unique";
				counts[quality] += 1;
			}
		}
		const total = counts.unique + counts.strange + counts.unusual;
		expect(counts.unusual / total).toBeGreaterThan(0.07);
		expect(counts.unusual / total).toBeLessThan(0.13);
		expect(counts.strange / total).toBeGreaterThan(0.21);
		expect(counts.strange / total).toBeLessThan(0.29);
	});

	test("a cleared boss wave gives at least one Unusual", () => {
		for (let index = 0; index < 200; index++) {
			const offer = rollGauntletOffer(`boss-${index}`, 5, index, {}, "medic");
			expect(
				offer.some((id) => gauntletPerkById(id)?.quality === "unusual")
			).toBe(true);
		}
		const plain = rollGauntletOffer("boss-1", 5, 1, {}, "medic", {
			bossCleared: false,
		});
		expect(
			plain.every((id) => gauntletPerkById(id)?.quality !== "unusual")
		).toBe(true);
	});

	test("never offers a perk at its max level or an excluded one", () => {
		const maxed = Object.fromEntries(
			GAUNTLET_PERKS.filter(
				(entry) => entry.id !== "phoenix" && entry.id !== "steady_aim"
			).map((entry) => [entry.id, entry.maxLevel])
		);
		for (let index = 0; index < 100; index++) {
			const offer = rollGauntletOffer(`m-${index}`, 10, index, maxed, "spy");
			expect([...offer].sort()).toEqual(["phoenix", "steady_aim"]);
		}
		for (let index = 0; index < 100; index++) {
			const offer = rollGauntletOffer(`x-${index}`, 2, index, {}, "spy", {
				exclude: [
					"quick_hands",
					"sandbag_plating",
					"steady_aim",
					"fleet_foot",
					"deep_pockets",
				],
			});
			expect([...offer].sort()).toEqual([
				"field_medic",
				"scrap_collector",
				"thick_skin",
			]);
		}
		const everything = Object.fromEntries(
			GAUNTLET_PERKS.map((entry) => [entry.id, entry.maxLevel])
		);
		expect(rollGauntletOffer("full", 9, 1, everything, "spy")).toEqual([]);
	});

	test("falls back to other qualities when the rolled one is used up", () => {
		const noUnusual = Object.fromEntries(
			GAUNTLET_PERKS.filter((entry) => entry.quality === "unusual").map(
				(entry) => [entry.id, 1]
			)
		);
		for (let index = 0; index < 100; index++) {
			const offer = rollGauntletOffer(
				`f-${index}`,
				10,
				index,
				noUnusual,
				"engineer"
			);
			expect(offer).toHaveLength(3);
			expect(
				offer.every((id) => gauntletPerkById(id)?.quality !== "unusual")
			).toBe(true);
		}
	});
});

describe("Gauntlet rewards", () => {
	test("pays 120 XP a wave and 400 a boss wave", () => {
		expect(gauntletRunXp(0)).toBe(0);
		expect(gauntletRunXp(4)).toBe(480);
		expect(gauntletRunXp(5)).toBe(5 * 120 + 400);
		expect(gauntletRunXp(12)).toBe(12 * 120 + 2 * 400);
		expect(gauntletBossWavesCleared(14)).toBe(2);
		expect(isGauntletBossWave(10)).toBe(true);
		expect(isGauntletBossWave(11)).toBe(false);
		expect(isGauntletBossWave(0)).toBe(false);
		expect(isGauntletBossWave(4, 2)).toBe(true);
	});

	test("gives 1 star per 5 waves cleared, at most 5", () => {
		expect([0, 4, 5, 9, 10, 24, 25, 60].map(gauntletStars)).toEqual([
			0, 0, 1, 1, 2, 4, 5, 5,
		]);
	});
});

const GOLDEN_SEED = 470_166_635;
const GOLDEN_DRAWS = [47, 11, 29, 11];
const GOLDEN_OFFER = ["scrap_collector", "giant_slayer", "deep_pockets"];
