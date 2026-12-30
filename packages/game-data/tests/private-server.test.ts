import { describe, expect, test } from "bun:test";

import {
	parsePrivateServer,
	SHOP_ITEMS,
	SHOP_ITEMS_ON_SALE,
	steamIdFrom,
} from "../src/index";

// Private servers of the Renown Pass. Example data only.

const ID = "76561198000000001";
const HOST = { image: null, name: "Example Saxton", steamId: ID };

describe("the Renown Pass offer", () => {
	test("costs $4.99 a month, names private servers and is not on sale", () => {
		const pass = SHOP_ITEMS.find((item) => item.id === "renown-pass");
		expect(pass?.price).toBe("$4.99 / month");
		expect(pass?.description).toStartWith("Private servers");
		expect(pass?.description.toLowerCase()).not.toContain("queue");
		expect(SHOP_ITEMS_ON_SALE.size).toBe(0);
	});
});

describe("steamIdFrom", () => {
	test("reads the 17 digits, alone or in a profile address", () => {
		expect(steamIdFrom(` ${ID} `)).toBe(ID);
		expect(steamIdFrom(`https://steamcommunity.com/profiles/${ID}/`)).toBe(ID);
		expect(steamIdFrom("https://steamcommunity.com/id/example")).toBeNull();
		expect(steamIdFrom(`https://evil.example/profiles/${ID}`)).toBeNull();
		expect(steamIdFrom("7656119800000000")).toBeNull();
		expect(steamIdFrom("")).toBeNull();
	});
});

describe("parsePrivateServer", () => {
	test("keeps an answer as the API sends it", () => {
		const answer = {
			invited: [
				{
					connectAddress: "example.test:27015",
					host: HOST,
					label: "Example Missions",
					ready: true,
				},
			],
			pass: { until: "2027-01-01T00:00:00.000Z" },
			server: {
				allow: [HOST],
				closing: false,
				connectAddress: null,
				label: "Example Missions",
				maxPlayers: 6,
				players: 0,
				ready: false,
			},
		};
		expect(parsePrivateServer(answer)).toEqual(answer);
	});

	test("drops an address that is not a plain host and port", () => {
		const parsed = parsePrivateServer({
			invited: [
				{ connectAddress: "a.test:1/x y", host: HOST, label: "", ready: true },
				{ connectAddress: null, host: { steamId: "x" } },
			],
			pass: null,
			server: null,
		});
		expect(parsed?.invited).toHaveLength(1);
		expect(parsed?.invited[0]?.connectAddress).toBeNull();
	});

	test("is null for anything else", () => {
		expect(parsePrivateServer(null)).toBeNull();
		expect(parsePrivateServer({ error: "No" })).toBeNull();
	});
});
