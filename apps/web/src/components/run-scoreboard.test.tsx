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
let shareText: typeof ResultModule.runShareText;

beforeAll(async () => {
	await fakeBoardScreens(mock);
	store = await import("./records-gate-store");
	({ RunScoreboardPanel: Panel } = await import("./portal/run-scoreboard"));
	({ MatchResultPanel: Result, runShareText: shareText } = await import(
		"./portal/match-result"
	));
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

describe("the run report's own numbers", () => {
	const draw = (run: RunSession) =>
		render(
			<Result
				runOverride={run}
				snapshot={SNAPSHOT}
				statsOverride={{ ...SNAPSHOT.defaultStats, creditsCollected: 73_838 }}
			/>
		);

	test("the credits are this run's, never the career's", () => {
		const html = draw({ ...RUN, scoreboard: SCOREBOARD });
		expect(html).toContain("<dt>Credits to XP</dt><dd>734</dd>");
		expect(html).not.toContain("73,838");
		// A run from before the scoreboard has no count of its own.
		expect(draw(RUN)).not.toContain("Credits to XP");
	});

	test("a late joiner of a cleared mission reads that the squad cleared it", () => {
		const late = { ...RUN, completed: false, squadCompleted: true };
		const html = draw(late);
		expect(html).toContain(">Cleared<");
		expect(html).toContain("it is not a");
		expect(shareText(late, "Mannworks", null)).toContain("cleared in");
		// The merc's own clear has no such note, and a lost run is over.
		expect(draw({ ...late, completed: true })).not.toContain("it is not a");
		const lost = draw({ ...late, squadCompleted: false });
		expect(lost).toContain(">Run over<");
		expect(lost).not.toContain("it is not a");
	});

	test("stars per wave are named by the wave played", () => {
		const html = draw({ ...RUN, waveStars: [4, 1, 3], waveStarsFrom: 4 });
		// React puts a comment between text and a number.
		const waves = html.replaceAll("<!-- -->", "").match(/Wave \d+/g);
		expect(waves).toEqual(["Wave 4", "Wave 5", "Wave 6"]);
	});

	test("only an Expedition is called one", () => {
		const label = (mode: RunSession["mode"]) =>
			/mr__label">([^<]+)</.exec(draw({ ...RUN, mode }))?.[1];
		expect(label("aot")).toBe("Mission");
		expect(label("rift")).toBe("Mission");
		expect(label("expedition")).toBe("Expedition");
	});
});
