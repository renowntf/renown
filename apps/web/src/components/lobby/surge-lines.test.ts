import { describe, expect, test } from "bun:test";
import type { Surge, SurgesAnswer } from "@renown/game-data";

import { surgeClock, surgeSlip, wayToExpeditions } from "./surge-lines";

const T0 = Date.parse("2026-12-13T10:00:00Z");

function surge(
	id: string,
	kind: Surge["kind"],
	startMin: number,
	minutes: number
): Surge {
	return {
		endsAt: new Date(T0 + (startMin + minutes) * 60_000).toISOString(),
		flash: false,
		id,
		kind,
		startsAt: new Date(T0 + startMin * 60_000).toISOString(),
	};
}

function answer(active: Surge | null, upcoming: Surge[]): SurgesAnswer {
	return { active, now: new Date(T0).toISOString(), upcoming };
}

describe("the lobby's surge ticket", () => {
	test("a Rush on says so, with its time left", () => {
		const slip = surgeSlip(
			answer(surge("dxp-20261213-1", "double_xp", -1, 5), []),
			T0
		);
		expect(slip?.state).toBe("on");
		expect(slip?.title).toBe("Double XP Rush");
		expect(slip?.flag).toBe("2x XP");
		expect(slip?.gives).toBe("2x XP from credits");
		expect(slip?.where).toBe("Every mode");
		expect(slip?.clock).toBe("4:00");
		expect(slip?.left).toBeCloseTo(0.8, 5);
		expect(slip?.spoken).toBe(
			"Double XP Rush is on, on every Renown server: 2x XP from credits, in every mode. 4:00 left."
		);
	});

	test("a Storm on names Expeditions", () => {
		const slip = surgeSlip(
			answer(surge("ocs-20261213-1", "overcharge", -5, 15), []),
			T0
		);
		expect(slip?.title).toBe("Overcharge Storm");
		expect(slip?.flag).toBe("Storm");
		expect(slip?.gives).toBe("3x charged robots, 1.5x XP each");
		expect(slip?.where).toBe("Expeditions only");
		expect(slip?.clock).toBe("10:00");
		expect(slip?.left).toBeCloseTo(2 / 3, 5);
		expect(slip?.spoken).toContain("in Expeditions. 10:00 left.");
	});

	test("nothing on: the soonest one next", () => {
		const slip = surgeSlip(
			answer(null, [
				surge("ocs-20261213-2", "overcharge", 200, 15),
				surge("dxp-20261213-2", "double_xp", 65, 5),
			]),
			T0
		);
		expect(slip?.state).toBe("next");
		expect(slip?.title).toBe("Double XP Rush");
		expect(slip?.clock).toBe("1h 05m");
		expect(slip?.minutes).toBe(5);
		expect(slip?.left).toBe(1);
		expect(slip?.soon).toBe(false);
		expect(slip?.spoken).toBe(
			"Next event on every Renown server: Double XP Rush, in 1 h 05 min, for 5 min. 2x XP from credits, in every mode."
		);
	});

	test("one that starts within the hour is soon", () => {
		const slip = surgeSlip(
			answer(null, [surge("ocs-20261213-2", "overcharge", 14, 15)]),
			T0
		);
		expect(slip?.state).toBe("next");
		expect(slip?.soon).toBe(true);
		expect(slip?.clock).toBe("14:00");
		expect(slip?.minutes).toBe(15);
	});

	test("an upcoming one that has started by now is on", () => {
		const slip = surgeSlip(
			answer(null, [surge("dxp-20261213-3", "double_xp", 2, 5)]),
			T0 + 3 * 60_000
		);
		expect(slip?.state).toBe("on");
		expect(slip?.clock).toBe("4:00");
	});

	test("one over by now is gone, and no answer is no ticket", () => {
		expect(
			surgeSlip(answer(surge("dxp-20261213-1", "double_xp", -10, 5), []), T0)
		).toBeNull();
		expect(surgeSlip(null, T0)).toBeNull();
	});

	test("the way to Expeditions, from another playlist's free sheet", () => {
		const opened: string[] = [];
		const open = (id: string) => opened.push(id);
		const lists = ["missions", "expeditions", "blitz"];
		wayToExpeditions(lists, "missions", false, open)?.();
		expect(opened).toEqual(["expeditions"]);
		expect(wayToExpeditions(lists, "expeditions", false, open)).toBeNull();
		expect(wayToExpeditions(lists, "missions", true, open)).toBeNull();
		expect(wayToExpeditions(["missions"], "missions", false, open)).toBeNull();
	});

	test("the clock", () => {
		expect(surgeClock(59_500)).toBe("1:00");
		expect(surgeClock(0)).toBe("0:00");
		expect(surgeClock(-5)).toBe("0:00");
		expect(surgeClock(3_600_000)).toBe("1h 00m");
	});
});
