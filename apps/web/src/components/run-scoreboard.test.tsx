import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import type { RunScoreboard, RunSession } from "@renown/game-data";

import { answer, only } from "./board-answers-fake";
import {
	fakeBoardScreens,
	forgetScreens,
	RUN,
	render,
	SNAPSHOT,
} from "./board-screens-fakes";
import type * as ResultModule from "./portal/match-result";
import type * as ScoreboardModule from "./portal/run-scoreboard";
import type * as StoreModule from "./records-gate-store";

// The run report's scoreboard: TF2's MvM scoreboard columns of one run
// (Score, Damage, Tank, Healing, Support, Credits) on the report, and
// nothing for a run from before the plugin sent them. Example data only.

const SCOREBOARD: RunScoreboard = {
	creditsCollected: 734,
	damage: 512,
	healing: 207,
	points: 412,
	supportPoints: 95,
	tankDamage: 618,
};

let store: typeof StoreModule;
let Panel: typeof ScoreboardModule.RunScoreboardPanel;
let Result: typeof ResultModule.MatchResultPanel;

beforeAll(async () => {
	await fakeBoardScreens(mock);
	store = await import("./records-gate-store");
	({ RunScoreboardPanel: Panel } = await import("./portal/run-scoreboard"));
	({ MatchResultPanel: Result } = await import("./portal/match-result"));
});

afterEach(forgetScreens);

describe("the run's scoreboard", () => {
	test("no scoreboard: nothing", () => {
		expect(render(<Panel scoreboard={undefined} />)).toBe("");
	});

	test("every TF2 MvM scoreboard column the run sent, with its number", () => {
		const html = render(<Panel scoreboard={SCOREBOARD} />);
		expect(html).toContain('data-testid="run-scoreboard"');
		for (const label of [
			"Points",
			"Damage dealt to robots",
			"Damage dealt to tanks",
			"Healing given",
			"Support points scored",
			"Credits collected",
		]) {
			expect(html).toContain(label);
		}
		for (const value of ["412", "512", "618", "207", "95", "734"]) {
			expect(html).toContain(`<b>${value}</b>`);
		}
	});

	test("the run report shows it under the run, and not for an older run", () => {
		answer(store.gateRead, only("runs"));
		const run: RunSession = { ...RUN, scoreboard: SCOREBOARD };
		const scored = render(<Result runOverride={run} snapshot={SNAPSHOT} />);
		expect(scored).toContain('data-testid="match-result"');
		expect(scored).toContain('data-testid="run-scoreboard"');
		const older = render(<Result runOverride={RUN} snapshot={SNAPSHOT} />);
		expect(older).toContain('data-testid="match-result"');
		expect(older).not.toContain('data-testid="run-scoreboard"');
	});
});
