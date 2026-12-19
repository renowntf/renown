import { describe, expect, test } from "bun:test";
import type { ServerBuildRow } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { ServerBuildList } from "./admin-server-build-list";

// The staff list of server builds. Example data only: the commits and the
// address are made up.

const MASTER = "a".repeat(40);
const AOT = "c".repeat(40);

const ROW: ServerBuildRow = {
	aotCommit: AOT,
	aotVersion: "1.1.9",
	buildCommit: MASTER,
	buildMissingSince: null,
	buildVersion: "2026.12.12",
	connectAddress: "builds.example.test:27015",
	label: "Example Server",
	lastSeenAt: "2026-12-13T03:00:00.000Z",
	map: "mvm_coaltown",
	match: "master",
	maxPlayers: 6,
	players: 2,
	runs: "Attack on Teufort",
	serverId: "example-01",
};

function render(servers: ServerBuildRow[]): string {
	return renderToStaticMarkup(
		<ServerBuildList
			view={{ master: { commit: MASTER, version: "2026.12.12" }, servers }}
		/>
	);
}

describe("Server builds list", () => {
	test("links each build to its commit and says how it stands", () => {
		const html = render([ROW]);
		expect(html).toContain(
			`href="https://github.com/renowntf/renown/commit/${MASTER}"`
		);
		expect(html).toContain("2026.12.12 · aaaaaaa");
		expect(html).toContain(
			`href="https://github.com/AttackOnTeufort/AOT/commit/${AOT}"`
		);
		expect(html).toContain("v1.1.9 · ccccccc");
		expect(html).toContain("builds.example.test:27015");
		expect(html).toContain("2/6");
		// What the pool runs it as now.
		expect(html).toContain("<dt>Runs</dt><dd>Attack on Teufort</dd>");
		expect(html).toContain("Matches master");
	});

	test("a server without a build says since when, with no link", () => {
		const html = render([
			{
				...ROW,
				aotCommit: null,
				aotVersion: null,
				buildCommit: null,
				buildMissingSince: "2026-12-12T20:00:00.000Z",
				buildVersion: null,
				match: null,
			},
		]);
		expect(html).toContain("Not reported since ");
		expect(html).not.toContain("<a ");
		expect(html).not.toContain("Matches master");
	});

	test("no heartbeat yet says so", () => {
		expect(render([])).toContain("No game server on the allow-list");
	});
});
