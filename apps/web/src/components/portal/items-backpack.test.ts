import { describe, expect, test } from "bun:test";

import { pickSound, tokenName } from "./items-backpack";

describe("backpack tokens", () => {
	test("a token is named after its class or slot, in title case", () => {
		expect(tokenName("class:commando:heavy")).toBe("Heavy Token");
		expect(tokenName("weapon:elite:melee")).toBe("Melee Token");
		expect(tokenName("class:freelance:demo-man")).toBe("Demo Man Token");
	});

	test("a weapon token picks up like a weapon, a class token by its kind", () => {
		expect(pickSound("token-weapon:elite:melee")).toBe("item-weapon");
		expect(pickSound("token-class:commando:heavy")).toBeUndefined();
		expect(pickSound("weapon-spell-exorcism-scattergun")).toBe("item-bottle");
	});
});
