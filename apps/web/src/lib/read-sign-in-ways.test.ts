import { describe, expect, test } from "bun:test";

import { finishSignInWays, readSignInWays } from "./read-sign-in-ways";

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

describe("the ways asked for before the session check ended", () => {
	const early = { email: true, steamId: STEAM_ID };
	const rows = [{ accountId: STEAM_ID, providerId: "steam" }];

	/** The ways found, and how often the API was asked again. */
	async function finish(asked: Parameters<typeof finishSignInWays>[0]) {
		let reads = 0;
		const ways = await finishSignInWays(asked, () => {
			reads += 1;
			return Promise.resolve({ data: rows, error: null });
		});
		return { reads, ways };
	}

	test("are used without asking twice", async () => {
		expect(await finish(Promise.resolve(early))).toEqual({
			reads: 0,
			ways: early,
		});
	});

	test("are read when nobody asked early, or that read failed", async () => {
		const read = { reads: 1, ways: { email: false, steamId: STEAM_ID } };
		expect(await finish(null)).toEqual(read);
		expect(await finish(Promise.resolve("failed"))).toEqual(read);
	});
});
