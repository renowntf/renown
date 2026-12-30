import { beforeAll, describe, expect, test } from "bun:test";
import type {
	PlayerMissionPlayAnswer,
	PlayerMissionRun,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as PlayModule from "./mission-play";
import { MissionPlayBody } from "./mission-play-view";
import { askAgainMs, partyWords, runWords } from "./mission-play-words";

// The start button on a shared mission's page and its states (#360). Example
// data only: the server and the missions are made up.

const ID = "abcdefghij12";
const FREE: PlayerMissionPlayAnswer = {
	blocked: null,
	free: true,
	party: 1,
	run: null,
};
const STARTING: PlayerMissionRun = {
	canStop: true,
	connectAddress: null,
	ended: null,
	missionId: ID,
	server: "Example Missions",
	startedAt: "2026-12-01T12:00:00.000Z",
	state: "starting",
};
const READY: PlayerMissionRun = {
	...STARTING,
	connectAddress: "example.test:27015",
	state: "ready",
};
const ENDED: PlayerMissionRun = {
	...STARTING,
	canStop: false,
	ended: "The run is over: won.",
	state: "ended",
};

const nothing = () => undefined;

const render = (change: Partial<PlayerMissionPlayAnswer>, busy = false) =>
	renderToStaticMarkup(
		<MissionPlayBody
			actions={{ busy, onStart: nothing, onStop: nothing }}
			answer={{ ...FREE, ...change }}
			id={ID}
		/>
	);

const START = 'data-testid="mission-start"';
const STOP = 'data-testid="mission-stop"';
const JOIN = 'data-testid="mission-join"';

let page: typeof PlayModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	page = await import("./mission-play");
}, 30_000);

describe("playing a shared mission on a Renown server", () => {
	test("offers the start, and says it pays nothing", () => {
		const html = render({});
		expect(html).toContain(START);
		expect(html).toContain("no XP, no drops and no records");
		expect(html).not.toContain(JOIN);
	});

	test("says why it cannot start instead of a dead button", () => {
		const blocked = render({
			blocked: "Only your party's leader can start it.",
		});
		expect(blocked).toContain("leader can start it.");
		expect(blocked).not.toContain("<button");
		const full = render({ free: false });
		expect(full).toContain("No server is free right now");
		expect(full).not.toContain("<button");
	});

	test("there is no way in before the server plays it", () => {
		const html = render({ blocked: "Your party has one.", run: STARTING });
		expect(html).toContain("Example Missions is loading it");
		expect(html).toContain(STOP);
		expect(html).not.toContain("steam://");
		expect(html).not.toContain(START);
	});

	test("once it does, the party joins and its leader may stop it", () => {
		const leader = render({ run: READY });
		expect(leader).toContain('href="steam://connect/example.test:27015"');
		expect(leader).toContain(STOP);
		const member = render({ run: { ...READY, canStop: false } });
		expect(member).toContain(JOIN);
		expect(member).not.toContain(STOP);
	});

	test("a run that is over says how, and another one can start", () => {
		const html = render({ run: ENDED });
		expect(html).toContain("The run is over: won.");
		expect(html).toContain(START);
		expect(html).not.toContain(JOIN);
	});

	test("a run of another mission leads to that mission's page", () => {
		const other = { ...READY, missionId: "zyxwvutsrq12" };
		const html = render({ run: other });
		expect(html).toContain('href="/workshop/zyxwvutsrq12"');
		expect(html).not.toContain(JOIN);
		expect(html).not.toContain(START);
	});

	test("a change on its way holds the buttons", () => {
		expect(render({}, true)).toContain("disabled");
	});

	test("the server draws the section before it knows who is there", () => {
		const html = renderToStaticMarkup(
			<page.MissionPlay id={ID} title="Two Cities" />
		);
		expect(html).toContain("Play it");
		expect(html).not.toContain("<button");
	});
});

describe("its words", () => {
	test("say where the run is, and who it is for", () => {
		expect(runWords(READY)).toBe(
			"Example Missions is ready. Only your party can join."
		);
		expect(runWords({ ...ENDED, ended: null })).toBe("The run is over.");
		expect(partyWords(1)).toBe("you");
		expect(partyWords(3)).toBe("your party of 3");
	});

	test("the page asks sooner while a server loads it", () => {
		expect(askAgainMs({ ...FREE, run: STARTING })).toBeLessThan(
			askAgainMs(FREE)
		);
		expect(askAgainMs(null)).toBe(askAgainMs(FREE));
	});
});
