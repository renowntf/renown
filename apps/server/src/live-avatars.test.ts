import { beforeEach, describe, expect, test } from "bun:test";

import {
	forgetLiveAvatars,
	liveAvatars,
	liveAvatarsSettled,
} from "./live-avatars";

// The pictures on the live board come from Steam in the background.

const A = "76561198000000001";
const B = "76561198000000002";
const PICTURE = "https://avatars.steamstatic.com/example_medium.jpg";

function reader(pictures: Record<string, string | null>) {
	const asked: string[][] = [];
	const read = (steamIds: readonly string[]) => {
		asked.push([...steamIds]);
		return Promise.resolve(
			new Map(
				steamIds.flatMap((steamId) =>
					steamId in pictures
						? [[steamId, { image: pictures[steamId] ?? null }] as const]
						: []
				)
			)
		);
	};
	return { asked, read };
}

describe("live avatars", () => {
	beforeEach(() => {
		forgetLiveAvatars();
	});

	test("answers at once and has the pictures on the next call", async () => {
		const steam = reader({ [A]: PICTURE });
		expect(liveAvatars([A, B], 1000, steam.read).size).toBe(0);
		await liveAvatarsSettled();
		const next = liveAvatars([A, B], 2000, steam.read);
		expect(next.get(A)).toBe(PICTURE);
		expect(next.has(B)).toBe(false);
		// Nobody is asked about twice within the wait.
		expect(steam.asked).toEqual([[A, B]]);
	});

	test("asks again about a merc without a picture after half a minute", async () => {
		const steam = reader({});
		liveAvatars([B], 0, steam.read);
		await liveAvatarsSettled();
		liveAvatars([B], 29_000, steam.read);
		liveAvatars([B], 31_000, steam.read);
		await liveAvatarsSettled();
		expect(steam.asked).toEqual([[B], [B]]);
	});

	test("keeps a picture while Steam does not answer", async () => {
		const steam = reader({ [A]: PICTURE });
		liveAvatars([A], 0, steam.read);
		await liveAvatarsSettled();
		const down = () => Promise.reject(new Error("Steam is down"));
		expect(liveAvatars([A], 700_000, down).get(A)).toBe(PICTURE);
		await liveAvatarsSettled();
		expect(liveAvatars([A], 701_000, down).get(A)).toBe(PICTURE);
	});
});
