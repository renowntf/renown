import { describe, expect, test } from "bun:test";

import { parsePictures, steamPicture } from "./player-pictures";

// #52: Steam hands out avatars on several hosts; every one of them must
// reach the cards, and nothing else may.
describe("steamPicture", () => {
	test("keeps every Steam avatar host", () => {
		for (const host of [
			"avatars.akamai.steamstatic.com",
			"avatars.cloudflare.steamstatic.com",
			"avatars.fastly.steamstatic.com",
			"avatars.steamstatic.com",
			"steamcdn-a.akamaihd.net",
		]) {
			expect(steamPicture(`https://${host}/ab_medium.jpg`)).toBe(
				`https://${host}/ab_medium.jpg`
			);
		}
	});

	test("drops other hosts, plain http and junk", () => {
		expect(steamPicture("https://example.com/a.jpg")).toBeNull();
		expect(steamPicture("http://avatars.steamstatic.com/a.jpg")).toBeNull();
		expect(steamPicture("not a url")).toBeNull();
		expect(steamPicture(42)).toBeNull();
		expect(steamPicture(null)).toBeNull();
	});
});

describe("parsePictures", () => {
	test("reads the pictures of a batch answer", () => {
		const pictures = parsePictures({
			pictures: {
				"76561198000000001": "https://avatars.akamai.steamstatic.com/a.jpg",
				"76561198000000002": "https://example.com/b.jpg",
			},
			players: {},
		});
		expect([...pictures]).toEqual([
			["76561198000000001", "https://avatars.akamai.steamstatic.com/a.jpg"],
		]);
	});

	test("an answer without pictures (an older API) has none", () => {
		expect(parsePictures({ players: {} }).size).toBe(0);
		expect(parsePictures(null).size).toBe(0);
	});
});
