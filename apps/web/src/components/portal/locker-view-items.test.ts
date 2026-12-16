import { describe, expect, test } from "bun:test";

import { qualityKind, qualityKindParts } from "./locker-view-items";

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
