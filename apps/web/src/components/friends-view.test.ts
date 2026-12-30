import { describe, expect, test } from "bun:test";

import type { SteamFriend, SteamFriendStatus } from "@renown/game-data";

import {
	friendFilterCounts,
	friendGroups,
	friendSorts,
	sortFriends,
} from "./friends-view";

// Example data only: made-up Steam friends.
function friend(
	displayName: string,
	status: SteamFriendStatus,
	onRenown: boolean,
	extra: Partial<SteamFriend> = {}
): SteamFriend {
	return {
		displayName,
		image: null,
		inParty: false,
		invited: false,
		onRenown,
		status,
		steamId: `steam-${displayName}`,
		...extra,
	};
}

const FRIENDS: readonly SteamFriend[] = [
	friend("Zed", "offline", true),
	friend("Scout", "online", false),
	friend("Medic", "online", true),
	friend("Engie", "away", true),
	friend("heavy", "in_tf2", true, {
		party: { members: 2, mode: "freely", requested: false },
	}),
	friend("Sniper", "in_tf2", false),
	friend("Demo", "offline", false),
	friend("Pyro", "online", true, { inParty: true }),
];

const names = (list: readonly SteamFriend[]) =>
	list.map((entry) => entry.displayName);

describe("sortFriends", () => {
	test("puts friends on Renown first, then by status and name", () => {
		expect(names(sortFriends(FRIENDS, ""))).toEqual([
			"heavy",
			"Medic",
			"Pyro",
			"Engie",
			"Zed",
			"Sniper",
			"Scout",
			"Demo",
		]);
	});

	test("sorts by name alone inside each group", () => {
		expect(names(sortFriends(FRIENDS, "", { sort: "name" }))).toEqual([
			"Engie",
			"heavy",
			"Medic",
			"Pyro",
			"Zed",
			"Demo",
			"Scout",
			"Sniper",
		]);
	});

	test("sorts by career level inside each group, then by name", () => {
		const levelled = [
			friend("Zed", "offline", true, { level: 12 }),
			friend("Medic", "online", true, { level: 3 }),
			friend("Engie", "away", true, { level: 12 }),
			friend("Pyro", "in_tf2", true),
			friend("Scout", "online", false, { level: 40 }),
			friend("Demo", "offline", false),
		];
		expect(names(sortFriends(levelled, "", { sort: "level" }))).toEqual([
			"Engie",
			"Zed",
			"Medic",
			"Pyro",
			"Scout",
			"Demo",
		]);
	});

	test("offers the level sort only once a friend has a level", () => {
		const ids = (list: readonly SteamFriend[]) =>
			friendSorts(list).map((entry) => entry.id);
		expect(ids(FRIENDS)).toEqual(["online", "name"]);
		const spy = friend("Spy", "online", true, { level: 7 });
		expect(ids([...FRIENDS, spy])).toEqual(["online", "level", "name"]);
	});

	test("keeps the search, whatever the case", () => {
		expect(names(sortFriends(FRIENDS, "  E "))).toEqual([
			"heavy",
			"Medic",
			"Engie",
			"Zed",
			"Sniper",
			"Demo",
		]);
		expect(sortFriends(FRIENDS, "nobody")).toEqual([]);
	});

	test("finds a friend without the accents of their name", () => {
		const jose = friend("José", "online", true);
		expect(names(sortFriends([...FRIENDS, jose], "jose"))).toEqual(["José"]);
	});

	test("filters by each chip", () => {
		const shown = (filter: Parameters<typeof sortFriends>[2]) =>
			names(sortFriends(FRIENDS, "", filter));
		expect(shown({ filter: "on-renown" })).toEqual([
			"heavy",
			"Medic",
			"Pyro",
			"Engie",
			"Zed",
		]);
		expect(shown({ filter: "not-on-renown" })).toEqual([
			"Sniper",
			"Scout",
			"Demo",
		]);
		expect(shown({ filter: "online" })).toEqual([
			"heavy",
			"Medic",
			"Pyro",
			"Engie",
			"Sniper",
			"Scout",
		]);
		expect(shown({ filter: "in-tf2" })).toEqual(["heavy", "Sniper"]);
		expect(shown({ filter: "in-party" })).toEqual(["heavy", "Pyro"]);
	});

	test("combines a filter with the search and the sort", () => {
		expect(
			names(sortFriends(FRIENDS, "o", { filter: "online", sort: "name" }))
		).toEqual(["Pyro", "Scout"]);
	});

	test("does not change the list it was given", () => {
		const before = names(FRIENDS);
		sortFriends(FRIENDS, "", { sort: "name" });
		expect(names(FRIENDS)).toEqual(before);
	});
});

describe("friend filter counts and groups", () => {
	test("counts every chip over the whole list", () => {
		expect(friendFilterCounts(FRIENDS)).toEqual({
			all: 8,
			"in-party": 2,
			"in-tf2": 2,
			"not-on-renown": 3,
			"on-renown": 5,
			online: 6,
			"played-together": 0,
		});
	});

	test("counts nothing for an empty list", () => {
		expect(friendFilterCounts([])).toEqual({
			all: 0,
			"in-party": 0,
			"in-tf2": 0,
			"not-on-renown": 0,
			"on-renown": 0,
			online: 0,
			"played-together": 0,
		});
	});

	test("cuts a sorted list into on Renown and the rest", () => {
		const groups = friendGroups(sortFriends(FRIENDS, ""));
		expect(names(groups.onRenown)).toEqual([
			"heavy",
			"Medic",
			"Pyro",
			"Engie",
			"Zed",
		]);
		expect(names(groups.rest)).toEqual(["Sniper", "Scout", "Demo"]);
	});
});
