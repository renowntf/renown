import { describe, expect, test } from "bun:test";
import { SMISSMAS_CONTRACTS } from "@renown/game-data";

import { contractPrizes, leadPrize, rewardPrizes } from "./contract-prizes";

const NO_PAY = { badge: "", bonusXp: 0, cosmetic: "", title: "" };

describe("what a contract pays", () => {
	test("every Smissmas item and title is the catalog's own item", () => {
		for (const contract of SMISSMAS_CONTRACTS) {
			const { cosmetic, title } = contract.reward;
			const items = contractPrizes(contract).filter(
				(prize) => prize.kind === "item"
			);
			expect(items.length).toBe(cosmetic || title ? 1 : 0);
			expect(
				contractPrizes(contract).some((prize) => prize.kind === "named")
			).toBe(false);
		}
	});

	test("an item the catalog does not know keeps its own name", () => {
		expect(rewardPrizes({ ...NO_PAY, cosmetic: "Rocket trail" })).toEqual([
			{ kind: "named", name: "Rocket trail", title: false },
		]);
	});

	test("the stub leads with the medal, and the bars come along", () => {
		const { lead, rest } = leadPrize(
			rewardPrizes({ ...NO_PAY, badge: "Tank buster" }, 9)
		);
		expect(lead).toEqual({ badge: "Tank buster", kind: "medal" });
		expect(rest).toEqual([{ amount: 9, kind: "bars" }]);
	});

	test("no pay, no stub", () => {
		expect(leadPrize(rewardPrizes(NO_PAY)).lead).toBeUndefined();
	});
});