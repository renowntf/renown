import { describe, expect, test } from "bun:test";

import {
	isSteamFeature,
	STEAM_FEATURES,
	STEAM_REQUIRED,
	steamRequiredBody,
	steamRequiredFeature,
} from "./steam-required";

describe("Steam-required answer", () => {
	test("the body carries the code, the feature and the plain line", () => {
		expect(steamRequiredBody("party")).toEqual({
			code: STEAM_REQUIRED,
			error: "Link your Steam account to use parties.",
			feature: "party",
		});
	});

	test("every feature reads back from its own body", () => {
		for (const feature of Object.keys(STEAM_FEATURES)) {
			expect(isSteamFeature(feature)).toBe(true);
			expect(
				steamRequiredFeature(
					409,
					steamRequiredBody(feature as keyof typeof STEAM_FEATURES)
				)
			).toBe(feature as keyof typeof STEAM_FEATURES);
		}
	});

	test("an unknown feature, another code or another status is not it", () => {
		expect(isSteamFeature("toString")).toBe(false);
		expect(
			steamRequiredFeature(409, { code: STEAM_REQUIRED, feature: "x" })
		).toBeNull();
		expect(
			steamRequiredFeature(409, { code: "OTHER", feature: "party" })
		).toBeNull();
		expect(steamRequiredFeature(403, steamRequiredBody("party"))).toBeNull();
	});
});
