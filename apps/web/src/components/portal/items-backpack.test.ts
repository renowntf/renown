import { beforeAll, describe, expect, test } from "bun:test";
import { TOKEN_TIERS } from "@renown/game-data";

import type * as Backpack from "./items-backpack";

let pickSound: typeof Backpack.pickSound;
let tokenItems: typeof Backpack.tokenItems;
let tokenName: typeof Backpack.tokenName;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ pickSound, tokenItems, tokenName } = await import("./items-backpack"));
}, 30_000);

describe("backpack tokens", () => {
	test("a token is named after its class or slot, in title case", () => {
		expect(tokenName("class:commando:heavy")).toBe("Heavy Token");
		expect(tokenName("weapon:elite:melee")).toBe("Melee Token");
		expect(tokenName("class:freelance:demo-man")).toBe("Demo Man Token");
	});

	test("a stack a token, and none for a token that is used up", () => {
		const items = tokenItems(
			{ "class:freelance:scout": 1, "weapon:elite:melee": 0 },
			TOKEN_TIERS
		);
		expect(items).toEqual([
			{
				count: 1,
				detail: "Freelance tier. You have 1.",
				id: "token-class:freelance:scout",
				image: "/assets/renown/items/token-scout-freelance.webp",
				kind: "tokens",
				label: "Scout Token",
				quality: "Contract token",
			},
		]);
	});

	test("a weapon token picks up like a weapon, a class token by its kind", () => {
		expect(pickSound("token-weapon:elite:melee")).toBe("item-weapon");
		expect(pickSound("token-class:commando:heavy")).toBeUndefined();
		expect(pickSound("weapon-spell-exorcism-scattergun")).toBe("item-bottle");
	});
});
