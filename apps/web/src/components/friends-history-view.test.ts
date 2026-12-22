import { describe, expect, test } from "bun:test";

import type { SteamFriend, SteamFriendStatus } from "@renown/game-data";

import {
	FRIEND_FILTERS,
	friendFilterCounts,
	friendSorts,
	playedTogetherText,
	sortFriends,
} from "./friends-view";
import { parseFriendsAnswer } from "./party-parse";

// Level and runs together on the friends list (friends-view.ts), as the API
// sends them (friend-history.ts). Example data only: made-up Steam friends.

const NOW = Date.parse("2026-12-10T12:00:00.000Z");
const DAY = 86_400_000;

function friend(
	displayName: string,
	status: SteamFriendStatus,
	onRenown: boolean,
	runs = 0,
	daysAgo: number | null = null
): SteamFriend {
	return {
		displayName,
		image: null,
		inParty: false,
		invited: false,
		lastPlayedAt:
			daysAgo === null ? null : new Date(NOW - daysAgo * DAY).toISOString(),
		level: null,
		onRenown,
		playedTogether: runs,
		status,
		steamId: `steam-${displayName}`,
	};
}

const FRIENDS: readonly SteamFriend[] = [
	friend("Zed", "offline", true, 4, 1),
	friend("Medic", "online", true),
	friend("heavy", "in_tf2", true, 1, 9),
	friend("Sniper", "in_tf2", false),
	friend("Demo", "offline", false, 2, 3),
];

const names = (list: readonly SteamFriend[]) =>
	list.map((entry) => entry.displayName);

describe("Recently played", () => {
	test("puts the latest run together first, Renown friends still on top", () => {
		expect(names(sortFriends(FRIENDS, "", { sort: "recent" }))).toEqual([
			"Zed",
			"heavy",
			"Medic",
			"Demo",
			"Sniper",
		]);
	});

	test("is offered only once a run was played together", () => {
		expect(friendSorts(FRIENDS).map((entry) => entry.id)).toEqual([
			"online",
			"recent",
			"name",
		]);
		const none = FRIENDS.map((entry) => ({ ...entry, playedTogether: 0 }));
		expect(friendSorts(none).map((entry) => entry.id)).toEqual([
			"online",
			"name",
		]);
		// An older API sends no runs at all.
		const older = FRIENDS.map(({ playedTogether: _, ...entry }) => entry);
		expect(friendSorts(older).map((entry) => entry.id)).toEqual([
			"online",
			"name",
		]);
	});
});

describe("Played together", () => {
	test("the chip shows the friends with a run together, and counts them", () => {
		expect(FRIEND_FILTERS.map((chip) => chip.id)).toContain("played-together");
		expect(
			names(sortFriends(FRIENDS, "", { filter: "played-together" }))
		).toEqual(["heavy", "Zed", "Demo"]);
		expect(friendFilterCounts(FRIENDS)["played-together"]).toBe(3);
	});

	test("says how many runs and when the last was", () => {
		const [zed, medic, heavy, , demo] = FRIENDS as [
			SteamFriend,
			SteamFriend,
			SteamFriend,
			SteamFriend,
			SteamFriend,
		];
		expect(playedTogetherText(zed, NOW, "UTC")).toBe(
			"4 runs together, last yesterday"
		);
		expect(playedTogetherText(heavy, NOW, "UTC")).toBe(
			"1 run together, last 9 days ago"
		);
		expect(playedTogetherText(demo, NOW, "UTC")).toBe(
			"2 runs together, last 3 days ago"
		);
		expect(playedTogetherText(medic, NOW, "UTC")).toBeNull();
		expect(
			playedTogetherText({ ...demo, lastPlayedAt: null }, NOW, "UTC")
		).toBe("2 runs together");
	});
});

describe("reading the friends answer", () => {
	test("takes level and runs together, and drops what is not one", () => {
		const answer = parseFriendsAnswer({
			friends: [
				{
					lastPlayedAt: "2026-12-09T08:00:00.000Z",
					level: 23,
					playedTogether: 5,
					steamId: "1",
				},
				{
					lastPlayedAt: "yesterday",
					level: -4,
					playedTogether: "lots",
					steamId: "2",
				},
				// An older API: none of the three.
				{ steamId: "3" },
			],
		});
		expect(answer?.friends[0]).toMatchObject({
			lastPlayedAt: "2026-12-09T08:00:00.000Z",
			level: 23,
			playedTogether: 5,
		});
		for (const index of [1, 2]) {
			expect(answer?.friends[index]).toMatchObject({
				lastPlayedAt: null,
				level: null,
				playedTogether: 0,
			});
		}
	});
});
