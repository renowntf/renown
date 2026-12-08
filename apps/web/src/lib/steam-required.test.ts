import { describe, expect, test } from "bun:test";
import {
	STEAM_FEATURES,
	steamRequiredBody,
	steamRequiredLine,
} from "@renown/game-data";

import { steamRequiredIn, steamRequiredOf } from "./steam-required";

const PLAIN_LINE = /^Link your Steam account to use \S/;

// R-07: the site reads the API's Steam-required answer in one place.

function answer(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		headers: { "content-type": "application/json" },
		status,
	});
}

describe("steamRequiredOf", () => {
	test("reads the feature of a 409 STEAM_REQUIRED answer", () => {
		expect(steamRequiredOf(409, steamRequiredBody("backpack"))).toBe(
			"backpack"
		);
		expect(steamRequiredOf(409, steamRequiredBody("season-pass"))).toBe(
			"season-pass"
		);
	});

	test("any other answer is not the Steam state", () => {
		expect(steamRequiredOf(404, steamRequiredBody("backpack"))).toBeNull();
		expect(
			steamRequiredOf(409, { error: "That banner cannot go up now." })
		).toBeNull();
		expect(
			steamRequiredOf(409, { code: "STEAM_REQUIRED", feature: "trading" })
		).toBeNull();
		expect(steamRequiredOf(409, null)).toBeNull();
		expect(steamRequiredOf(500, steamRequiredBody("party"))).toBeNull();
	});
});

describe("steamRequiredIn", () => {
	test("reads a fetch answer and leaves its body for the caller", async () => {
		const response = answer(409, steamRequiredBody("locker"));
		expect(await steamRequiredIn(response)).toBe("locker");
		expect(await response.json()).toMatchObject({ feature: "locker" });
	});

	test("a 200 or a 409 that is not JSON is not the Steam state", async () => {
		expect(await steamRequiredIn(answer(200, { ok: true }))).toBeNull();
		expect(
			await steamRequiredIn(new Response("not json", { status: 409 }))
		).toBeNull();
	});
});

describe("steamRequiredLine", () => {
	test("one plain line per feature", () => {
		expect(steamRequiredLine("backpack")).toBe(
			"Link your Steam account to use your backpack"
		);
		for (const feature of Object.keys(STEAM_FEATURES)) {
			expect(steamRequiredLine(feature as keyof typeof STEAM_FEATURES)).toMatch(
				PLAIN_LINE
			);
		}
	});
});
