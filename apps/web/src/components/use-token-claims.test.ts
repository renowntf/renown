import { beforeAll, describe, expect, test } from "bun:test";

import type * as TokenClaims from "./use-token-claims";

let parsePickedToken: typeof TokenClaims.parsePickedToken;
let parseTokenClaims: typeof TokenClaims.parseTokenClaims;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ parsePickedToken, parseTokenClaims } = await import("./use-token-claims"));
}, 30_000);

describe("the token claims of the API", () => {
	test("each claim that waits, and nothing that is not one", () => {
		expect(parseTokenClaims({ claims: [{ id: "makegood-262" }] })).toEqual([
			"makegood-262",
		]);
		expect(parseTokenClaims({ claims: [{ id: "" }, null, 3] })).toEqual([]);
		expect(parseTokenClaims({ claims: [] })).toEqual([]);
		expect(parseTokenClaims(null)).toEqual([]);
	});

	test("a pick answers the token and what the merc holds now", () => {
		const token = "class:freelance:scout";
		expect(
			parsePickedToken({
				claimId: "makegood-262",
				token,
				tokens: { [token]: 3, "weapon:elite:melee": 0, broken: "2" },
			})
		).toEqual({ token, tokens: { [token]: 3 } });
		expect(parsePickedToken({ token })).toBeNull();
		expect(parsePickedToken({ error: "No" })).toBeNull();
	});
});
