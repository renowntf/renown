import {
	buildDayVersion,
	buildMatch,
	isPlaylistId,
	type ServerBuildMatch,
	type ServerBuildRow,
	type ServerBuildsView,
	serverTypeById,
} from "@renown/game-data";
import type { Db, Document } from "mongodb";

import { liveServerType } from "./server-pool";

// The staff list of server builds (routes/server-builds.ts): what each game
// server's heartbeat says of its Renown plugin and AOT builds, and how its
// plugin stands against master on GitHub.

const GITHUB_API = "https://api.github.com/repos/renowntf/renown";
const TIMEOUT_MS = 5000;
/** How long master's head is trusted before GitHub is asked again. */
const MASTER_TTL_MS = 5 * 60_000;
/** After GitHub did not answer, how long before it is asked again. */
const MISS_TTL_MS = 60_000;
const COMMIT = /^[0-9a-f]{40}$/;
/** GitHub lists at most this many files in a compare. */
const COMPARE_FILES_MAX = 300;

/** The build fields of a heartbeat, as the plugin sends them. */
export interface HeartbeatBuild {
	aotCommit?: string;
	aotVersion?: string;
	buildCommit?: string;
	buildVersion?: string;
}

/**
 * The build fields to store with a heartbeat. A heartbeat without a build
 * (an older or a local plugin) keeps the time it stopped reporting one, so
 * the staff list can say since when.
 */
export function heartbeatBuildFields(
	heartbeat: HeartbeatBuild,
	existing: { readonly [field: string]: unknown } | null,
	syncedAt: Date
) {
	const kept = existing?.buildMissingSince;
	return {
		aotCommit: heartbeat.aotCommit ?? null,
		aotVersion: heartbeat.aotVersion ?? null,
		buildCommit: heartbeat.buildCommit ?? null,
		buildMissingSince: heartbeat.buildCommit
			? null
			: kept instanceof Date
				? kept
				: syncedAt,
		buildVersion: heartbeat.buildVersion ?? null,
	};
}

type CompareAnswer = { files: string[] | null; status: string };

let master: { at: number; head: ServerBuildsView["master"] } | null = null;
const compares = new Map<string, CompareAnswer>();

/** Forgets what GitHub said (tests). */
export function forgetGitHubAnswers(): void {
	master = null;
	compares.clear();
}

async function askGitHub(path: string): Promise<unknown> {
	try {
		const response = await fetch(`${GITHUB_API}${path}`, {
			headers: {
				Accept: "application/vnd.github+json",
				"User-Agent": "renown-api",
			},
			redirect: "error",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		return response.ok ? await response.json() : null;
	} catch {
		return null;
	}
}

/** Master's head commit and its version; null when GitHub did not answer. */
export async function masterHead(
	now: number
): Promise<ServerBuildsView["master"]> {
	if (master && now - master.at < (master.head ? MASTER_TTL_MS : MISS_TTL_MS)) {
		return master.head;
	}
	const answer = (await askGitHub("/commits/master")) as {
		commit?: { committer?: { date?: unknown } };
		sha?: unknown;
	} | null;
	const sha = answer?.sha;
	const date = answer?.commit?.committer?.date;
	const at = typeof date === "string" ? new Date(date) : null;
	const head =
		typeof sha === "string" && COMMIT.test(sha) && at && !Number.isNaN(+at)
			? { commit: sha, version: buildDayVersion(at) }
			: null;
	master = { at: now, head };
	return head;
}

/** GitHub's compare of a build with master: kept, as commits never change. */
async function compareWithMaster(
	build: string,
	head: string
): Promise<CompareAnswer | null> {
	const key = `${build}...${head}`;
	const known = compares.get(key);
	if (known) {
		return known;
	}
	const answer = (await askGitHub(
		`/compare/${build}...${head}?per_page=${COMPARE_FILES_MAX}`
	)) as { files?: { filename?: unknown }[]; status?: unknown } | null;
	if (typeof answer?.status !== "string" || !Array.isArray(answer.files)) {
		return null;
	}
	const files = answer.files
		.map((file) => file.filename)
		.filter((name): name is string => typeof name === "string");
	const compare = {
		files: files.length >= COMPARE_FILES_MAX ? null : files,
		status: answer.status,
	};
	compares.set(key, compare);
	return compare;
}

async function matchOf(
	build: string | null,
	head: ServerBuildsView["master"]
): Promise<ServerBuildMatch | null> {
	if (!build) {
		return null;
	}
	const compare =
		head && build !== head.commit
			? await compareWithMaster(build, head.commit)
			: null;
	return buildMatch(build, head?.commit ?? null, compare);
}

function iso(value: unknown): string | null {
	return value instanceof Date && !Number.isNaN(+value)
		? value.toISOString()
		: null;
}

function text(value: unknown): string | null {
	return typeof value === "string" && value.length > 0 ? value : null;
}

function count(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** The stored heartbeats of the servers still on the allow-list, newest first. */
export function readHeartbeats(
	db: Db,
	isKnown: (serverId: string) => boolean
): Promise<Document[]> {
	return db
		.collection("renown_server_heartbeats")
		.find({})
		.sort({ syncedAt: -1 })
		.toArray()
		.then((documents) =>
			documents.filter(
				(document) =>
					typeof document.serverId === "string" && isKnown(document.serverId)
			)
		);
}

/** What a stored heartbeat runs now, by name (server-pool.ts). */
function runsOf(document: Document): string {
	const { map, mode, playlistId, serverType } = document;
	const type = liveServerType({
		map,
		mode: mode === "expedition" || mode === "aot" ? mode : "rift",
		playlistId: isPlaylistId(playlistId) ? playlistId : null,
		serverType: serverType === "aot" ? "aot" : null,
	});
	return serverTypeById(type).label;
}

/** Each stored heartbeat as a row of the staff list, with its build. */
export async function serverBuildRows(
	documents: readonly Document[],
	head: ServerBuildsView["master"]
): Promise<ServerBuildRow[]> {
	const servers: ServerBuildRow[] = [];
	for (const document of documents) {
		const lastSeenAt = iso(document.syncedAt);
		const serverId = text(document.serverId);
		if (!(lastSeenAt && serverId)) {
			continue;
		}
		const buildCommit = COMMIT.test(String(document.buildCommit))
			? (document.buildCommit as string)
			: null;
		servers.push({
			aotCommit: text(document.aotCommit),
			aotVersion: text(document.aotVersion),
			buildCommit,
			// Never reported since this server was first seen, for a server
			// whose heartbeats all came before builds were stored.
			buildMissingSince: buildCommit
				? null
				: (iso(document.buildMissingSince) ??
					iso(document.firstSeenAt) ??
					lastSeenAt),
			buildVersion: text(document.buildVersion),
			connectAddress: text(document.connectAddress),
			label: text(document.label) ?? serverId,
			lastSeenAt,
			map: text(document.map) ?? "",
			match: await matchOf(buildCommit, head),
			maxPlayers: count(document.maxPlayers),
			players: count(document.players),
			runs: runsOf(document),
			serverId,
		});
	}
	return servers;
}
