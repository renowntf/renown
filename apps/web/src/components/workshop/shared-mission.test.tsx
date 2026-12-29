import { beforeAll, describe, expect, test } from "bun:test";
import {
	newPlayerMission,
	newPlayerMissionSquad,
	PLAYER_MISSION_TANK,
	type PlayerMissionWave,
	playerMissionRobot,
	type SharedPlayerMission,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as SharedModule from "./shared-mission";
import type * as PreviewModule from "./wave-preview";

// A shared mission's page as the server draws it: what its maker typed
// reaches it as text and nothing else, the wave bars show every robot once,
// and staff's tools are not there for a visitor. Example data only.

let page: typeof SharedModule;
let preview: typeof PreviewModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	page = await import("./shared-mission");
	preview = await import("./wave-preview");
}, 30_000);

const nameOf = (robot: string) => playerMissionRobot(robot)?.name as string;
const wave = (...robots: string[]): PlayerMissionWave => ({
	currency: 1500,
	squads: robots.map(newPlayerMissionSquad),
});
const shared = (
	change: Partial<SharedPlayerMission["mission"]> = {},
	name = "Example Gray"
): SharedPlayerMission => ({
	id: "abcdefghij12",
	maker: { name, steamId: null },
	mission: { ...newPlayerMission(), title: "Two Cities", ...change },
	sharedAt: "2026-12-01T12:00:00.000Z",
});

describe("a shared mission's page", () => {
	test("says the mission, its maker, its map and what it pays", () => {
		const html = renderToStaticMarkup(
			<page.SharedMission
				shared={shared({
					startingCurrency: 1000,
					waves: [wave("scout"), wave("pyro")],
				})}
			/>
		);
		expect(html).toContain("<h1>Two Cities</h1>");
		expect(html).toContain("Example Gray");
		expect(html).toContain("Decoy");
		expect(html).toContain("4,000 in all");
		expect(html).toContain("Download .pop");
		expect(html).toContain('href="/workshop"');
	});

	test("draws what its maker typed as text", () => {
		const html = renderToStaticMarkup(
			<page.SharedMission
				shared={shared(
					{
						description: "</p><script>alert(2)</script>",
						title: "<img src=x onerror=alert(1)>",
					},
					"<script>alert(3)</script>"
				)}
			/>
		);
		expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
		expect(html).toContain("&lt;/p&gt;&lt;script&gt;alert(2)");
		expect(html).not.toContain("<img src=x");
		expect(html).not.toContain("<script>alert");
	});

	test("has no staff tools for a visitor, there or not", () => {
		for (const html of [
			renderToStaticMarkup(<page.SharedMission shared={shared()} />),
			renderToStaticMarkup(<page.NoSharedMission id="abcdefghij12" />),
		]) {
			expect(html).not.toContain("Take the page down");
			expect(html).not.toContain("Put the page back");
		}
	});
});

describe("the wave bar", () => {
	const bar = (shown: PlayerMissionWave, picked: string | null = null) =>
		renderToStaticMarkup(
			<preview.WaveBar
				label="Robots of wave 1"
				onPick={() => undefined}
				picked={picked}
				wave={shown}
			/>
		);

	test("shows each robot once, with all that come", () => {
		const html = bar(wave("scout", "giant-heavy", "scout"), "giant-heavy");
		expect(html.split("<button").length - 1).toBe(2);
		expect(html).toContain(`aria-label="24 ${nameOf("scout")}, show it"`);
		expect(html).toContain(`aria-label="1 ${nameOf("giant-heavy")}, show it"`);
		expect(html.split('aria-pressed="true"').length - 1).toBe(1);
	});

	test("a wave without robots says so", () => {
		expect(bar(wave())).toContain("No robots in this wave");
	});
});

describe("the robot on the stage", () => {
	test("is the picked one while it still comes, else a giant, else the first", () => {
		const waves = [wave("scout"), wave("pyro", "giant-heavy")];
		expect(preview.shownRobot(waves, "pyro")?.id).toBe("pyro");
		expect(preview.shownRobot(waves, "spy")?.id).toBe("giant-heavy");
		expect(preview.shownRobot([wave("pyro", "scout")], null)?.id).toBe("pyro");
		expect(preview.shownRobot([wave()], "pyro")).toBeNull();
	});

	test("a Tank stands there with the health its maker set", () => {
		const tank = { ...newPlayerMissionSquad(PLAYER_MISSION_TANK) };
		tank.tankHealth = 32_000;
		const waves = [wave("scout"), { currency: 0, squads: [tank] }];
		expect(preview.tankHealthIn(waves)).toBe(32_000);
		expect(preview.tankHealthIn([wave("scout")])).toBeNull();
	});
});
