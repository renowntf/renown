import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";

import { type FriendSource, followFriends } from "./friends";

// The friend list on a fake steam-user. Example ids only.

const FRIEND = "76561198000007001";
const WAITING = "76561198000007002";
const NEW = "76561198000007003";

function example() {
	const events = new EventEmitter();
	const steam = Object.assign(events, {
		myFriends: {} as Record<string, number>,
	});
	const requests: string[] = [];
	const friends = followFriends(steam as FriendSource, (steamId) =>
		requests.push(steamId)
	);
	return { friends, requests, steam };
}

describe("followFriends", () => {
	test("accepts the requests that waited once the list is here", () => {
		const { friends, requests, steam } = example();
		steam.emit("loggedOn");
		expect(requests).toEqual([]);
		expect(friends.isKnown()).toBe(false);
		steam.myFriends = { [FRIEND]: 3, [WAITING]: 2 };
		steam.emit("friendsList");
		expect(requests).toEqual([WAITING]);
		expect(friends.isKnown()).toBe(true);
		expect(friends.isFriend(FRIEND)).toBe(true);
		expect(friends.isFriend(WAITING)).toBe(false);
	});

	test("accepts a request made while it is signed in", () => {
		const { requests, steam } = example();
		steam.emit("friendsList");
		steam.emit("friendRelationship", { getSteamID64: () => NEW }, 2);
		steam.emit("friendRelationship", { getSteamID64: () => FRIEND }, 3);
		expect(requests).toEqual([NEW]);
	});

	test.each(["disconnected", "error"])(
		"does not trust the list after %s, until the next one",
		(event) => {
			const { friends, steam } = example();
			steam.emit("friendsList");
			steam.emit(event, {});
			expect(friends.isKnown()).toBe(false);
			steam.emit("friendsList");
			expect(friends.isKnown()).toBe(true);
		}
	);
});
