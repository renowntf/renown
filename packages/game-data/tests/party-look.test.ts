import { describe, expect, test } from "bun:test";

import {
	PARTY_LOOK_PITCH,
	PARTY_LOOK_YAW,
	parsePartyLook,
} from "../src/party-look";

// Example data only.
const steamId = "76561198000009001";

describe("A party look", () => {
	test("is a direction in whole degrees, or nothing", () => {
		expect(parsePartyLook({ look: { pitch: -8, yaw: 41 }, steamId })).toEqual({
			look: { pitch: -8, yaw: 41 },
			steamId,
		});
		expect(parsePartyLook({ look: null, steamId })).toEqual({
			look: null,
			steamId,
		});
	});

	test("past what a neck does, or malformed, is dropped", () => {
		for (const look of [
			{ pitch: 0, yaw: PARTY_LOOK_YAW + 1 },
			{ pitch: PARTY_LOOK_PITCH + 1, yaw: 0 },
			{ pitch: 0.5, yaw: 0 },
			{ yaw: 3 },
			"left",
			undefined,
		]) {
			expect(parsePartyLook({ look, steamId })).toBeNull();
		}
		expect(parsePartyLook({ look: null })).toBeNull();
		expect(parsePartyLook(null)).toBeNull();
	});
});