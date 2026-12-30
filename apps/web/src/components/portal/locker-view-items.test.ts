import { describe, expect, test } from "bun:test";

import type { CosmeticItem } from "../cosmetics/types";
import {
	alsoEarnedLine,
	priceOf,
	qualityKind,
	qualityKindParts,
	sourceLine,
} from "./locker-view-items";

describe("an item's quality and kind", () => {
	test("the quality comes before the kind", () => {
		const hat = { kind: "hat", quality: "genuine" } as const;
		expect(qualityKind(hat)).toBe("Genuine Hat");
		expect(qualityKindParts(hat)).toEqual({ kind: "Hat", quality: "Genuine" });
	});

	test("an unusual effect does not say Unusual twice", () => {
		const effect = { kind: "unusual", quality: "unusual" } as const;
		expect(qualityKind(effect)).toBe("Unusual effect");
		expect(qualityKindParts(effect).quality).toBe("");
	});

	test("an unusual hat still says its quality", () => {
		expect(qualityKind({ kind: "hat", quality: "unusual" })).toBe(
			"Unusual Hat"
		);
	});
});

describe("a Noise Maker (renown#672)", () => {
	const silent = {
		alsoEarned: { how: "The Smissmas pass" },
		blurb: "",
		id: "noisemaker-a",
		kind: "noisemaker",
		name: "Example Noise Maker",
		quality: "unique",
		source: { bars: 9, kind: "bars" },
	} as const satisfies CosmeticItem;

	test("without a sound it has no price, and says why", () => {
		expect(priceOf(silent)).toBeNull();
		expect(sourceLine(silent)).toBe("Not for sale until it makes a sound");
		expect(alsoEarnedLine(silent)).toBe("Earned by: The Smissmas pass");
	});

	test("with a sound it is on the shelf again", () => {
		const loud = { ...silent, sound: "example-sound" };
		expect(priceOf(loud)).toBe(9);
		expect(sourceLine(loud)).toStartWith("Mann Co. Catalog");
		expect(alsoEarnedLine(loud)).toBe("Or earn it: The Smissmas pass");
	});
});
