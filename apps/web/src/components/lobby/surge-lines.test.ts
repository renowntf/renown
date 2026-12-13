import { describe, expect, test } from "bun:test";
import type { Surge, SurgesAnswer } from "@renown/game-data";

import { surgeClock, surgeLine } from "./surge-lines";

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

describe("the lobby's surge line", () => {
	test("a Rush on says so, with its time left", () => {
		const line = surgeLine(
			answer(surge("dxp-20261213-1", "double_xp", -1, 5), []),
			T0
		);
		expect(line?.state).toBe("on");
		expect(line?.title).toBe("Double XP Rush");
		expect(line?.tag).toBe("2x XP on");
		expect(line?.text).toContain("every Renown server, 4:00 left");
	});

	test("a Storm on names Expeditions", () => {
		const line = surgeLine(
			answer(surge("ocs-20261213-1", "overcharge", -5, 15), []),
			T0
		);
		expect(line?.title).toBe("Overcharge Storm");
		expect(line?.tag).toBe("Storm on");
		expect(line?.text).toContain(
			"In Expeditions, 3x the charged robots, each worth 1.5x XP."
		);
		expect(line?.text).toContain("10:00 left");
	});

	test("nothing on: the soonest one next", () => {
		const line = surgeLine(
			answer(null, [
				surge("ocs-20261213-2", "overcharge", 200, 15),
				surge("dxp-20261213-2", "double_xp", 65, 5),
			]),
			T0
		);
		expect(line?.state).toBe("next");
		expect(line?.title).toBe("Double XP Rush");
		expect(line?.tag).toBe("In 1 h 05 min");
		expect(line?.text).toContain("for 5 min");
	});

	test("an upcoming one that has started by now is on", () => {
		const line = surgeLine(
			answer(null, [surge("dxp-20261213-3", "double_xp", 2, 5)]),
			T0 + 3 * 60_000
		);
		expect(line?.state).toBe("on");
		expect(line?.text).toContain("4:00 left");
	});

	test("one over by now is gone, and no answer is no line", () => {
		expect(
			surgeLine(answer(surge("dxp-20261213-1", "double_xp", -10, 5), []), T0)
		).toBeNull();
		expect(surgeLine(null, T0)).toBeNull();
	});

	test("the clock", () => {
		expect(surgeClock(59_500)).toBe("1:00");
		expect(surgeClock(0)).toBe("0:00");
		expect(surgeClock(-5)).toBe("0:00");
		expect(surgeClock(3_600_000)).toBe("1 h 00 min");
	});
});
