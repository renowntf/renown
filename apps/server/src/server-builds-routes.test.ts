import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { ServerBuildsView } from "@renown/game-data";

import {
	database,
	postJson,
	realFetch,
	request,
	resetRouteInvariants,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { forgetGitHubAnswers } from "./server-builds";

// The staff list of server builds (routes/server-builds.ts) and the build
// fields of the heartbeat. Example data only: the accounts, commits and
// addresses below are made up, and GitHub is a stand-in.

useRenownRoutes();

const PATH = "/api/renown/admin/server-builds";
const ADMIN = { id: "builds-admin-1", name: "Example Admin", role: "admin" };
const MERC = { id: "builds-merc-1", name: "Example Merc" };
const MASTER = "a".repeat(40);
const OLD = "b".repeat(40);
const AOT = "c".repeat(40);

let githubCalls: string[] = [];
let compareFiles: string[] = [];

function stubGitHub(): void {
	githubCalls = [];
	globalThis.fetch = (async (
		input: string | URL | Request,
		init?: RequestInit
	) => {
		const url = String(input instanceof Request ? input.url : input);
		if (!url.startsWith("https://api.github.com/")) {
			return await realFetch(input, init);
		}
		githubCalls.push(url);
		if (url.endsWith("/commits/master")) {
			return Response.json({
				commit: { committer: { date: "2026-12-12T23:30:00Z" } },
				sha: MASTER,
			});
		}
		return Response.json({
			files: compareFiles.map((filename) => ({ filename })),
			status: "ahead",
		});
	}) as typeof fetch;
}

function heartbeat(sequence: number, build: Record<string, string> = {}) {
	return postJson(
		"/api/renown/server-heartbeat",
		{
			connectAddress: "builds.example.test:27015",
			label: "Example Server",
			map: "mvm_coaltown",
			maxPlayers: 6,
			missionId: "example-mission",
			mode: "rift",
			players: 2,
			sequence,
			serverId: "teufort-01",
			status: "live",
			syncedAt: new Date().toISOString(),
			...build,
		},
		{ authorization: `Bearer ${syncToken}` }
	);
}

async function view(): Promise<ServerBuildsView> {
	const response = await request(PATH);
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("private, no-store");
	return (await response.json()) as ServerBuildsView;
}

beforeEach(() => {
	resetRouteInvariants();
	forgetGitHubAnswers();
	compareFiles = [];
	stubGitHub();
});

afterEach(() => {
	globalThis.fetch = realFetch;
	setSession(null);
});

describe("Server builds", () => {
	test("only staff can read the list", async () => {
		expect((await request(PATH)).status).toBe(403);
		setSession({ user: MERC });
		expect((await request(PATH)).status).toBe(403);
	});

	test("a server on master shows its builds, address and players", async () => {
		expect(
			(
				await heartbeat(1, {
					aotCommit: AOT,
					aotVersion: "1.1.9",
					buildCommit: MASTER,
					buildVersion: "2026.12.12",
				})
			).status
		).toBe(202);
		setSession({ user: ADMIN });
		const builds = await view();
		expect(builds.master).toEqual({ commit: MASTER, version: "2026.12.12" });
		expect(builds.servers).toHaveLength(1);
		expect(builds.servers[0]).toMatchObject({
			aotCommit: AOT,
			aotVersion: "1.1.9",
			buildCommit: MASTER,
			buildMissingSince: null,
			buildVersion: "2026.12.12",
			connectAddress: "builds.example.test:27015",
			label: "Example Server",
			map: "mvm_coaltown",
			match: "master",
			maxPlayers: 6,
			players: 2,
			runs: "Missions",
			serverId: "teufort-01",
		});
		// Master's head is asked once, then kept.
		await view();
		expect(githubCalls).toHaveLength(1);
	});

	test("the list says what each server runs now, as the pool moves it", async () => {
		await heartbeat(1, { playlistId: "gauntlet" });
		setSession({ user: ADMIN });
		expect((await view()).servers[0]?.runs).toBe("Gauntlet");
		await heartbeat(2, { map: "ctf_2fort", mode: "aot", serverType: "aot" });
		expect((await view()).servers[0]?.runs).toBe("Attack on Teufort");
	});

	test("an older build is behind only when master changed the game since", async () => {
		await heartbeat(1, { buildCommit: OLD, buildVersion: "2026.12.10" });
		setSession({ user: ADMIN });
		compareFiles = ["apps/web/src/app/page.tsx"];
		expect((await view()).servers[0]?.match).toBe("same-game");
		forgetGitHubAnswers();
		compareFiles = ["game/tf/addons/sourcemod/scripting/renown.sp"];
		expect((await view()).servers[0]?.match).toBe("behind");
	});

	test("a server without a build says since when it has not reported one", async () => {
		await heartbeat(1);
		const first = database
			.documents("renown_server_heartbeats")
			.find((document) => document.serverId === "teufort-01");
		const since = first?.buildMissingSince;
		expect(since).toBeInstanceOf(Date);
		setSession({ user: ADMIN });
		await heartbeat(2);
		const row = (await view()).servers[0];
		expect(row?.buildCommit).toBeNull();
		expect(row?.match).toBeNull();
		expect(row?.buildMissingSince).toBe((since as Date).toISOString());
		// A build reported again clears it.
		await heartbeat(3, { buildCommit: MASTER, buildVersion: "2026.12.12" });
		expect((await view()).servers[0]?.buildMissingSince).toBeNull();
	});

	test("without GitHub the builds still show, unmatched", async () => {
		await heartbeat(1, { buildCommit: OLD, buildVersion: "2026.12.10" });
		globalThis.fetch = (async () =>
			new Response("rate limited", { status: 403 })) as unknown as typeof fetch;
		setSession({ user: ADMIN });
		const builds = await view();
		expect(builds.master).toBeNull();
		expect(builds.servers[0]?.buildCommit).toBe(OLD);
		expect(builds.servers[0]?.match).toBe("unknown");
	});

	test("a build field of the wrong shape is refused", async () => {
		const shapes: Record<string, string>[] = [
			{ buildCommit: "abc1234" },
			{ buildVersion: "12/13/2026" },
			{ aotVersion: "1.1.9 <b>" },
		];
		for (const build of shapes) {
			expect((await heartbeat(1, build)).status).toBe(403);
		}
	});
});
