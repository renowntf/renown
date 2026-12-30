import { describe, expect, test } from "bun:test";

import { readSignInWays } from "./read-sign-in-ways";

const STEAM_ID = "76561198000000001";

describe("the ways an account signs in", () => {
	test("are read from the API's list", async () => {
		const data = [
			{ accountId: "user-1", providerId: "credential" },
			{ accountId: STEAM_ID, providerId: "steam" },
		];
		expect(
			await readSignInWays(() => Promise.resolve({ data, error: null }))
		).toEqual({ email: true, steamId: STEAM_ID });
	});

	test("an error answer is a failed read, not an account without any", async () => {
		expect(
			await readSignInWays(() =>
				Promise.resolve({ data: null, error: { status: 503 } })
			)
		).toBe("failed");
	});

	test("no connection is a failed read too", async () => {
		expect(
			await readSignInWays(() => Promise.reject(new TypeError("no network")))
		).toBe("failed");
	});
});
