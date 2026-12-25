import { describe, expect, test } from "bun:test";

import {
	BATTLE_PASS_THEME_IDS,
	COSMETIC_CATALOG,
	type CosmeticEarnRule,
	type CosmeticItem,
	FREE_PASS_ITEMS,
	isCosmeticSlot,
	passForSeason,
} from "../src/index";

// The season pass's items in the cosmetic catalog (cosmetics/pass-items.ts).
// renown#340: a claim pays the wallet a catalog id. The Locker drops an id the
// catalog does not have, so the merc's reward would be gone.

const PASSES = BATTLE_PASS_THEME_IDS.map((theme) =>
	passForSeason(
		{ id: "season-4", number: 4, startDate: "2026-12-01", theme: "auto" },
		{ theme }
	)
);

/** The grants an item is given for, in any part of its rules. */
function grantsOf(item: CosmeticItem | undefined): string[] {
	const read = (rule: CosmeticEarnRule | undefined): string[] => {
		if (rule?.type === "anyOf") {
			return rule.rules.flatMap(read);
		}
		return rule?.type === "rewardGrant" ? [rule.itemId] : [];
	};
	return read(
		item?.source.kind === "earned" ? item.source.rule : item?.alsoEarned?.rule
	);
}

describe("the season pass in the cosmetic catalog", () => {
	for (const { rewards: all, theme } of PASSES) {
		test(`every free ${theme} reward with a slot is in the catalog`, () => {
			const rewards = all.filter(
				(reward) => reward.track === "free" && isCosmeticSlot(reward.kind)
			);
			expect(rewards.length).toBeGreaterThan(5);
			const missing = rewards.filter(
				(reward) =>
					!COSMETIC_CATALOG.some(
						(item) => item.id === reward.cosmeticId && item.kind === reward.kind
					)
			);
			expect(missing.map((reward) => reward.label)).toEqual([]);
		});

		test(`a free ${theme} grant gives its item, by its old id too`, () => {
			for (const { passId, reward } of FREE_PASS_ITEMS.filter(
				(pass) => pass.theme === theme && isCosmeticSlot(pass.reward.kind)
			)) {
				const item = COSMETIC_CATALOG.find(
					(entry) => entry.id === reward.cosmeticId
				);
				const granted = grantsOf(item);
				expect(granted).toContain(reward.cosmeticId);
				// The sheens and the event items never had an id of the pass.
				if (granted.length > 1) {
					expect(granted).toContain(passId);
				}
			}
		});
	}

	test("the catalog names no item of a pass's premium column", () => {
		const free = new Set(FREE_PASS_ITEMS.map(({ passId }) => passId));
		const listed = COSMETIC_CATALOG.filter((item) =>
			item.id.startsWith("pass-")
		);
		expect(listed.length).toBeGreaterThan(20);
		expect(listed.filter((item) => !free.has(item.id))).toEqual([]);
		const premium = PASSES.flatMap((pass) => pass.rewards).filter(
			(reward) =>
				reward.track === "premium" && reward.cosmeticId?.startsWith("pass-")
		);
		expect(premium.length).toBeGreaterThan(0);
		expect(
			premium.filter((reward) =>
				COSMETIC_CATALOG.some((item) => item.id === reward.cosmeticId)
			)
		).toEqual([]);
	});

	test("every drawn free item has its look or its picture", () => {
		const looks = ["frame", "nameplate", "profileEffect"];
		const pictures = ["banner", "emote", "stamp"];
		for (const { reward } of FREE_PASS_ITEMS) {
			const item = COSMETIC_CATALOG.find(
				(entry) => entry.id === reward.cosmeticId
			);
			if (looks.includes(reward.kind)) {
				expect({ id: item?.id, look: typeof item?.effect }).toEqual({
					id: reward.cosmeticId,
					look: "string",
				});
			}
			if (pictures.includes(reward.kind)) {
				expect(item?.image ?? reward.image ?? reward.cosmeticId).toStartWith(
					"/assets/"
				);
			}
		}
	});
});
