import { beforeEach, describe, expect, test } from "bun:test";
import type { PartyQueue, PartyQueueStage } from "@renown/game-data";

import { promisedAddress, promiseLaunch } from "./expedition-launch";

// "TF2 opens when it is up": the promise of Join now on the Expeditions card.
// Example data only.

const ADDRESS = "203.0.113.5:27015";

function queue(stage: PartyQueueStage): PartyQueue {
	const held = stage === "preparing" || stage === "ready";
	return {
		entryIds: ["example-entry"],
		etaSeconds: null,
		joinedAt: "2026-12-17T00:00:00.000Z",
		match: held
			? {
					connectAddress: stage === "ready" ? ADDRESS : null,
					entryId: "example-entry",
					expiresAt: "2026-12-17T00:05:00.000Z",
					label: "Example Expedition",
					serverId: "example-1",
				}
			: null,
		position: held ? 0 : 1,
		stage,
	};
}

beforeEach(() => promiseLaunch(false));

describe("TF2 opens when the Expedition server is up", () => {
	test("once, after the server woke and loaded", () => {
		promiseLaunch(true);
		// The page may draw again before the queue's answer is there.
		expect(promisedAddress(null)).toBeNull();
		expect(promisedAddress(queue("starting"))).toBeNull();
		expect(promisedAddress(queue("preparing"))).toBeNull();
		expect(promisedAddress(queue("ready"))).toBe(ADDRESS);
		expect(promisedAddress(queue("ready"))).toBeNull();
	});

	test("at once when the queue's first answer holds a ready slot", () => {
		promiseLaunch(true);
		expect(promisedAddress(queue("ready"))).toBe(ADDRESS);
	});

	test("not for a queue nobody pressed Join now for", () => {
		expect(promisedAddress(queue("ready"))).toBeNull();
		promiseLaunch(true);
		promiseLaunch(false);
		expect(promisedAddress(queue("ready"))).toBeNull();
	});

	test("not after the merc left that queue", () => {
		promiseLaunch(true);
		promisedAddress(queue("searching"));
		expect(promisedAddress(null)).toBeNull();
		expect(promisedAddress(queue("ready"))).toBeNull();
	});
});
