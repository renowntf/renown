import { describe, expect, test } from "bun:test";
import type { Surge, SurgesAnswer } from "@renown/game-data";

import {
	nextSurgeAsk,
	SURGES_LONGEST_MS,
	SURGES_SPREAD_MS,
} from "./surge-ask";

const NOW = Date.parse("2026-12-16T12:00:00.000Z");
const MINUTE = 60_000;

function surge(startsIn: number, minutes: number): Surge {
	return {
		endsAt: new Date(NOW + (startsIn + minutes) * MINUTE).toISOString(),
		flash: false,
		id: `example-${startsIn}`,
		kind: "double_xp",
		startsAt: new Date(NOW + startsIn * MINUTE).toISOString(),
	};
}

function answer(active: Surge | null, upcoming: Surge[]): SurgesAnswer {
	return { active, now: new Date(NOW).toISOString(), upcoming };
}

describe("when the lobby asks for the surge plan again", () => {
	test("just after the next surge starts", () => {
		expect(nextSurgeAsk(answer(null, [surge(20, 5), surge(60, 5)]), 0)).toBe(
			20 * MINUTE + 500
		);
	});

	test("just after the one that runs ends", () => {
		expect(nextSurgeAsk(answer(surge(-2, 5), [surge(40, 15)]), 0)).toBe(
			3 * MINUTE + 500
		);
	});

	test("within the hour when nothing is near", () => {
		expect(nextSurgeAsk(answer(null, [surge(300, 5)]), 0)).toBe(
			SURGES_LONGEST_MS + 500
		);
		expect(nextSurgeAsk(answer(null, []), 0)).toBe(SURGES_LONGEST_MS + 500);
	});

	test("spread out, so open tabs do not all ask at once", () => {
		const soon = answer(null, [surge(20, 5)]);
		expect(nextSurgeAsk(soon, 1) - nextSurgeAsk(soon, 0)).toBe(
			SURGES_SPREAD_MS
		);
	});
});
