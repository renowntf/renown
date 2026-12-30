import { beforeAll, describe, expect, test } from "bun:test";
import type { LiveTrade } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as DeskRules from "./trade-desk-rules";
import type { CounterWait as CounterWaitType } from "./trade-desk-wait";

let CounterWait: typeof CounterWaitType;
let rules: typeof DeskRules;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	rules = await import("./trade-desk-rules");
	({ CounterWait } = await import("./trade-desk-wait"));
});

type Side = LiveTrade["you"];

const here: Side = { confirmed: false, items: [], present: true, ready: false };
const gone: Side = { ...here, present: false };

function counter(you: Side, them: Side, status = "open"): LiveTrade {
	return {
		partner: { displayName: "Rusty Valve" },
		status,
		them,
		you,
	} as unknown as LiveTrade;
}

describe("a merc who left the counter", () => {
	test("is away on the tray, and not still choosing", () => {
		const { TRAY_STATES, trayState } = rules;
		expect(TRAY_STATES[trayState(gone, "open")]).toBe("Away");
		expect(trayState({ ...gone, ready: true }, "open")).toBe("left");
		expect(trayState(here, "open")).toBe("choosing");
		expect(trayState(gone, "waiting")).toBe("away");
		// What they confirmed counts without them.
		expect(trayState({ ...gone, confirmed: true }, "open")).toBe("confirmed");
	});

	test("is named in the line at every step", () => {
		const ready = { ...here, ready: true };
		const steps = [
			[counter(here, gone), true, "bare"],
			[counter(here, gone), false, "ready"],
			[counter(ready, gone), false, "hold"],
			[counter(ready, { ...gone, ready: true }), false, "confirm"],
			[
				counter({ ...ready, confirmed: true }, { ...gone, ready: true }),
				false,
				"sent",
			],
		] as const;
		for (const [trade, bare, step] of steps) {
			const said = rules.liveStep(trade, false, bare);
			expect(said.step).toBe(step);
			expect(said.line).toStartWith("Rusty Valve is away from the counter.");
		}
		expect(rules.liveStep(counter(here, here), false, false).line).toBe(
			"Ready up when both sides look right."
		);
	});
});

describe("the line under the trays", () => {
	const next = { line: "Next", lost: false, problem: null };

	test("says what was refused, but never over a change", () => {
		const refused = { ...next, problem: "Refused" };
		expect(rules.counterLine({ ...next, step: "ready" })).toBe("Next");
		expect(rules.counterLine({ ...refused, step: "ready" })).toBe("Refused");
		expect(rules.counterLine({ ...refused, step: "locked" })).toBe("Next");
	});

	test("says first of all that the network is gone", () => {
		expect(
			rules.counterLine({
				line: "Next",
				lost: true,
				problem: "Refused",
				step: "locked",
			})
		).toBe(rules.LOST_LINE);
	});
});

describe("a counter that is not on screen yet", () => {
	test("always has a way back", () => {
		for (const [lost, problem, words] of [
			[false, null, "Walking up to the counter"],
			[true, null, rules.LOST_LINE],
			[false, "This trade is over.", "This trade is over."],
		] as const) {
			const markup = renderToStaticMarkup(
				<CounterWait lost={lost} onBack={() => undefined} problem={problem} />
			);
			expect(markup).toContain(words);
			expect(markup).toContain("Back</button>");
		}
	});
});

test("a chat line that did not go through stays in the box", () => {
	expect(rules.draftAfter(" Deal? ", "Deal?", true)).toBe("");
	expect(rules.draftAfter(" Deal? ", "Deal?", false)).toBe(" Deal? ");
	expect(rules.draftAfter("Deal? Or not", "Deal?", true)).toBe("Deal? Or not");
});
