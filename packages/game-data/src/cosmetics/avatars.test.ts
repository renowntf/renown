import { describe, expect, test } from "bun:test";

import {
	COSMETIC_CATALOG,
	cleanCosmeticLoadout,
	FREE_COSMETIC_IDS,
} from "../cosmetics";
import { TF_CLASS_IDS } from "../live-match";
import { avatarClassOf } from "./avatars";

describe("the merc as a profile picture", () => {
	const items = COSMETIC_CATALOG.filter((item) => item.kind === "avatar");

	test("one for each class, free, and its id tells the class", () => {
		expect(items.map((item) => avatarClassOf(item.id)).toSorted()).toEqual(
			[...TF_CLASS_IDS].toSorted()
		);
		for (const item of items) {
			expect(FREE_COSMETIC_IDS).toContain(item.id);
			expect(item.classes).toEqual([avatarClassOf(item.id) ?? ""]);
		}
	});

	test("no other id is a merc", () => {
		expect(avatarClassOf(undefined)).toBeUndefined();
		expect(avatarClassOf("avatar-saxton")).toBeUndefined();
		expect(avatarClassOf("hat-bonk-helm")).toBeUndefined();
	});

	test("the slot takes a picture and nothing else", () => {
		expect(cleanCosmeticLoadout({ avatar: "avatar-spy" })).toEqual({
			avatar: "avatar-spy",
		});
		expect(cleanCosmeticLoadout({ avatar: "hat-bonk-helm" })).toEqual({});
		expect(cleanCosmeticLoadout({ hat: "avatar-spy" })).toEqual({});
	});
});
