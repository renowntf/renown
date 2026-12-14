import { describe, expect, test } from "bun:test";

import { lowPerfBootScript } from "./boot-script";
import {
	autoReason,
	type DeviceSignals,
	isSlowSample,
	LOW_PERF_KEY,
	LOW_PERF_MARK,
	lowPerfLine,
	parseChoice,
	resolveLowPerf,
	SLOW_FRAMES_KEY,
} from "./detect";

/** A strong desktop: nothing calls for the mode. */
const STRONG: DeviceSignals = {
	cores: 8,
	memory: 8,
	reducedMotion: false,
	saveData: false,
	slowFrames: false,
	webgl: true,
};

describe("autoReason", () => {
	test("a strong device needs nothing", () => {
		expect(autoReason(STRONG)).toBeNull();
	});

	test("each weak signal turns it on, with its reason", () => {
		expect(autoReason({ ...STRONG, webgl: false })).toBe("no-webgl");
		expect(autoReason({ ...STRONG, memory: 2 })).toBe("memory");
		expect(autoReason({ ...STRONG, memory: 0.5 })).toBe("memory");
		expect(autoReason({ ...STRONG, cores: 2 })).toBe("cores");
		expect(autoReason({ ...STRONG, saveData: true })).toBe("save-data");
		expect(autoReason({ ...STRONG, reducedMotion: true })).toBe(
			"reduced-motion"
		);
		expect(autoReason({ ...STRONG, slowFrames: true })).toBe("slow-frames");
	});

	test("memory and cores just above the line, or unknown, count as strong", () => {
		expect(autoReason({ ...STRONG, memory: 4 })).toBeNull();
		expect(autoReason({ ...STRONG, memory: undefined })).toBeNull();
		expect(autoReason({ ...STRONG, cores: 4 })).toBeNull();
		// Browsers that do not tell report 0 cores.
		expect(autoReason({ ...STRONG, cores: 0 })).toBeNull();
	});

	test("no WebGL is named first when several apply", () => {
		expect(
			autoReason({
				...STRONG,
				memory: 1,
				reducedMotion: true,
				slowFrames: true,
				webgl: false,
			})
		).toBe("no-webgl");
		expect(autoReason({ ...STRONG, memory: 1, slowFrames: true })).toBe(
			"memory"
		);
	});
});

describe("resolveLowPerf", () => {
	test("without a choice the device decides", () => {
		expect(resolveLowPerf(null, null).on).toBe(false);
		expect(resolveLowPerf(null, "memory").on).toBe(true);
	});

	test("the player's choice always beats the device", () => {
		expect(resolveLowPerf("off", "memory")).toEqual({
			choice: "off",
			on: false,
			reason: "memory",
		});
		expect(resolveLowPerf("off", "no-webgl").on).toBe(false);
		expect(resolveLowPerf("on", null)).toEqual({
			choice: "on",
			on: true,
			reason: null,
		});
	});
});

describe("parseChoice", () => {
	test("reads only what the switch writes", () => {
		expect(parseChoice("on")).toBe("on");
		expect(parseChoice("off")).toBe("off");
		expect(parseChoice(null)).toBeNull();
		expect(parseChoice("true")).toBeNull();
		expect(parseChoice("")).toBeNull();
	});
});

describe("lowPerfLine", () => {
	test("says why the device turned it on", () => {
		expect(lowPerfLine(resolveLowPerf(null, "memory"))).toBe(
			"Turned on automatically: this device has 2 GB of memory or less."
		);
		expect(lowPerfLine(resolveLowPerf(null, "slow-frames"))).toBe(
			"Turned on automatically: 3D ran below 30 frames a second here."
		);
	});

	test("names the player's choice", () => {
		expect(lowPerfLine(resolveLowPerf("on", null))).toBe("On by your choice.");
		expect(lowPerfLine(resolveLowPerf("off", null))).toBe(
			"Off by your choice."
		);
		expect(lowPerfLine(resolveLowPerf("off", "no-webgl"))).toBe(
			"Off by your choice, though this browser can't draw 3D."
		);
	});

	test("says what it does while off", () => {
		expect(lowPerfLine(resolveLowPerf(null, null))).toContain(
			"Still pictures instead of 3D"
		);
	});
});

/** Frame gaps for `seconds` at a steady `fps`. */
function steady(fps: number, seconds: number): number[] {
	return Array.from({ length: Math.round(fps * seconds) }, () => 1000 / fps);
}

describe("isSlowSample", () => {
	test("a steady 60 or 45 frames a second is fine", () => {
		expect(isSlowSample(steady(60, 3))).toBe(false);
		expect(isSlowSample(steady(45, 3))).toBe(false);
	});

	test("a sustained 20 frames a second is slow", () => {
		expect(isSlowSample(steady(20, 3))).toBe(true);
		expect(isSlowSample(steady(28, 3))).toBe(true);
	});

	test("one long frame in a smooth run is not slow", () => {
		expect(isSlowSample([...steady(60, 3), 1500])).toBe(false);
	});

	test("too short a sample judges nothing", () => {
		expect(isSlowSample(steady(10, 1))).toBe(false);
		expect(isSlowSample([])).toBe(false);
	});
});

/** Runs the top-of-page script against a fake browser; true when it marked
 * <html>. */
function bootMarks({
	choice = null,
	cores = 8,
	memory = 8,
	reducedMotion = false,
	saveData = false,
	slow = false,
}: {
	choice?: string | null;
	cores?: number;
	memory?: number | undefined;
	reducedMotion?: boolean;
	saveData?: boolean;
	slow?: boolean;
}): boolean {
	const marks: string[] = [];
	const store: Record<string, string> = {};
	if (choice) {
		store[LOW_PERF_KEY] = choice;
	}
	if (slow) {
		store[SLOW_FRAMES_KEY] = "1";
	}
	new Function(
		"localStorage",
		"navigator",
		"matchMedia",
		"document",
		lowPerfBootScript()
	)(
		{ getItem: (key: string) => store[key] ?? null },
		{
			connection: { saveData },
			deviceMemory: memory,
			hardwareConcurrency: cores,
		},
		() => ({ matches: reducedMotion }),
		{ documentElement: { setAttribute: (name: string) => marks.push(name) } }
	);
	return marks.includes(LOW_PERF_MARK);
}

describe("lowPerfBootScript", () => {
	test("agrees with the rules before the page's code runs", () => {
		expect(bootMarks({})).toBe(false);
		expect(bootMarks({ memory: 2 })).toBe(true);
		expect(bootMarks({ memory: undefined })).toBe(false);
		expect(bootMarks({ cores: 2 })).toBe(true);
		expect(bootMarks({ saveData: true })).toBe(true);
		expect(bootMarks({ reducedMotion: true })).toBe(true);
		expect(bootMarks({ slow: true })).toBe(true);
	});

	test("the player's choice beats every signal", () => {
		expect(bootMarks({ choice: "on" })).toBe(true);
		expect(bootMarks({ choice: "off", memory: 1, slow: true })).toBe(false);
	});

	test("a browser that throws leaves the page unmarked", () => {
		expect(() =>
			new Function("localStorage", "document", lowPerfBootScript())(
				{
					getItem: () => {
						throw new Error("blocked");
					},
				},
				{ documentElement: { setAttribute: () => undefined } }
			)
		).not.toThrow();
	});
});
