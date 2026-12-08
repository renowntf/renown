import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { EXPEDITION_AOT_MAPS } from "@renown/game-data";
import { AotTickets } from "./aot-extras";
import { FINE_PRINT, QUEUES } from "./aot-facts";
import { expeditionLiveStops, expeditionRouteLine } from "./aot-facts-more";

// The page lists only what is live: the Expedition ticket names live stops
// and nothing else, and no line promises a stop that is not live yet.
const FUTURE = /none yet|Next, as|test suite|join as|\bsoon\b|not yet/i;

describe("Expedition live stops", () => {
	test("only maps that passed the suite, by tour stop name", () => {
		expect(
			expeditionLiveStops([
				{ mapId: "cp_badlands", suite: "pass" },
				{ mapId: "cp_foundry", suite: "pending" },
				{ mapId: "ctf_2fort", suite: "pass" },
			])
		).toEqual(["Badlands", "2Fort"]);
	});

	test("none when no map passed", () => {
		expect(
			expeditionLiveStops([{ mapId: "cp_foundry", suite: "pending" }])
		).toEqual([]);
	});

	test("the default list is game-data's passing maps", () => {
		const passing = EXPEDITION_AOT_MAPS.filter((m) => m.suite === "pass");
		expect(expeditionLiveStops()).toHaveLength(passing.length);
	});
});

describe("Expedition route line", () => {
	test("names the live stops", () => {
		expect(expeditionRouteLine(["Badlands", "Foundry"])).toBe(
			"On the tour now: Badlands, Foundry."
		);
	});

	test("is left out with no live stop", () => {
		expect(expeditionRouteLine([])).toBeNull();
	});
});

describe("The tickets", () => {
	test("with live stops: the Expedition ticket names them and nothing else", () => {
		const html = renderToStaticMarkup(
			<AotTickets liveStops={["Badlands", "Foundry"]} />
		);
		expect(html).toContain("On the tour now: Badlands, Foundry.");
		expect(html).toContain("All five stops.");
		expect(html).not.toMatch(FUTURE);
	});

	test("with no live stop: no route line on the Expedition ticket", () => {
		const html = renderToStaticMarkup(<AotTickets liveStops={[]} />);
		expect(html).not.toContain("On the tour now");
		expect(html).not.toMatch(FUTURE);
		// The Missions ticket keeps its line; the Expedition ticket has none.
		expect(html.match(/aot-ticket__route/g)).toHaveLength(1);
	});

	test("the page's queue and fine print words promise no future stop", () => {
		for (const queue of QUEUES) {
			expect(`${queue.body} ${queue.who}`).not.toMatch(FUTURE);
		}
		for (const item of FINE_PRINT) {
			expect(`${item.q} ${item.a}`).not.toMatch(FUTURE);
		}
	});
});
