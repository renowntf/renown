// The staff list of server builds (the admin page, Servers): each game
// server's Renown plugin and AOT builds as its heartbeat reports them, and
// whether its plugin is master's. The API builds it (apps/server
// server-builds.ts), the admin page shows it (admin-server-builds.tsx).

export const RENOWN_COMMIT_URL = "https://github.com/renowntf/renown/commit/";
export const AOT_COMMIT_URL = "https://github.com/AttackOnTeufort/AOT/commit/";

/**
 * The repo paths a game server's package is built from: a commit that
 * changes none of them ships nothing to the game servers, so a server on an
 * older build still runs what master would give it. The same list as the
 * game autoship's.
 */
export const GAME_BUILD_PATHS: readonly string[] = [
	"game/",
	"packages/game-data/",
	"tools/aot-files.ts",
	"tools/aot-source.ts",
	"tools/aot.lock.json",
	"tools/build-server-package.sh",
	"tools/compile-sourcemod.ps1",
	"tools/fetch-sourcemod-runtime.ps1",
	"tools/generate-map-rotation.ts",
	"tools/generate-mvm-contract-seed.ts",
	"tools/package-sourcemod.ps1",
	"tools/patches/",
	"tools/verify-accelerator-runtime.ps1",
	"tools/verify-ripext-runtime.ps1",
];

/**
 * How a server's plugin build stands against master:
 * - "master": it is master's commit
 * - "same-game": older, but no game file changed on master since
 * - "behind": master changed the game since; the server takes it when empty
 * - "off-master": a commit master does not contain (a branch or test build)
 * - "unknown": GitHub did not answer, so nobody can say
 */
export type ServerBuildMatch =
	| "master"
	| "same-game"
	| "behind"
	| "off-master"
	| "unknown";

export interface ServerBuildRow {
	/** The AOT commit the plugin was built with (tools/aot.lock.json). */
	aotCommit: string | null;
	/** The AOT release running beside it, "1.1.2"; null when not loaded. */
	aotVersion: string | null;
	/** The commit the Renown plugin was built from; null when not reported. */
	buildCommit: string | null;
	/** Since when the server sends heartbeats without a build; null while it
	 * reports one. */
	buildMissingSince: string | null;
	/** "2026.12.13", the day of the plugin's commit. */
	buildVersion: string | null;
	/** Staff only: the address players connect to. */
	connectAddress: string | null;
	label: string;
	/** Its last heartbeat. */
	lastSeenAt: string;
	map: string;
	/** Null without a build. */
	match: ServerBuildMatch | null;
	maxPlayers: number;
	players: number;
	/**
	 * What it runs now, as the pool moved it: "Missions", "Attack on
	 * Teufort" (server-types.ts).
	 */
	runs: string;
	serverId: string;
}

export interface ServerBuildsView {
	/** Master's head on GitHub; null when GitHub did not answer. */
	master: { commit: string; version: string } | null;
	servers: ServerBuildRow[];
}

/** Whether a change to these files ships to the game servers. */
export function touchesGameBuild(files: readonly string[]): boolean {
	return files.some((file) =>
		GAME_BUILD_PATHS.some((path) =>
			path.endsWith("/") ? file.startsWith(path) : file === path
		)
	);
}

/**
 * How a build stands against master, from GitHub's compare of build...master:
 * its status, and the files changed (null when GitHub listed only some).
 */
export function buildMatch(
	build: string,
	master: string | null,
	compare: {
		files: readonly string[] | null;
		status: string;
	} | null
): ServerBuildMatch {
	if (master !== null && build === master) {
		return "master";
	}
	if (master === null || compare === null) {
		return "unknown";
	}
	if (compare.status === "identical") {
		return "master";
	}
	if (compare.status !== "ahead") {
		return "off-master";
	}
	if (compare.files === null) {
		return "unknown";
	}
	return touchesGameBuild(compare.files) ? "behind" : "same-game";
}

/** "2026.12.13": a day in UTC as Renown's version name. */
export function buildDayVersion(date: Date): string {
	return date.toISOString().slice(0, 10).replaceAll("-", ".");
}
