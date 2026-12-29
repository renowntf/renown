import { afterAll, afterEach, describe, expect, spyOn, test } from "bun:test";
import { fileURLToPath } from "node:url";
import {
	PLAYLIST_IDS,
	type PlaylistState,
	QUEUE_MAX_ENTRIES,
	QUEUE_PICK_REFUSED,
	QUEUE_PICK_TOO_MANY,
} from "@renown/game-data";

import {
	database,
	heartbeat,
	leader,
	post,
	request,
	signIn,
	usePartyRoutes,
} from "./party-routes-harness";

// "Queue all" in the mission picker, as the site builds it, against the
// party desk's check of the request. Example data only: made-up mercs.

usePartyRoutes();

interface PickGroupLike {
	entries: readonly { id: string }[];
	playlist: { id: string };
}

/** The site's own picker code (apps/web mission-pick.ts), not a copy. */
const picker = (await import(
	fileURLToPath(
		new URL("../../web/src/components/mission-pick.ts", import.meta.url)
	)
)) as {
	pickableIds: (groups: readonly PickGroupLike[]) => readonly string[];
	pickGroups: (
		playlists: readonly PlaylistState[],
		partySize?: number
	) => readonly PickGroupLike[];
	togglePicks: (
		picked: readonly string[],
		available: readonly string[],
		ids: readonly string[],
		on: boolean
	) => readonly string[];
};

async function playlistsOnScreen(): Promise<readonly PlaylistState[]> {
	const response = await request("/api/renown/playlists");
	expect(response.status).toBe(200);
	return ((await response.json()) as { playlists: PlaylistState[] }).playlists;
}

/** What one "Queue all" press sends for these playlist groups. */
function queueAll(
	groups: readonly PickGroupLike[],
	picked: readonly string[] = []
): readonly string[] {
	const available = picker.pickableIds(groups);
	const ids = groups.flatMap((group) => group.entries.map((entry) => entry.id));
	return picker.togglePicks(picked, available, ids, true);
}

// Effect's logger writes a warning as time and level, the line, the request.
const log = spyOn(console, "log").mockImplementation(() => undefined);
afterEach(() => log.mockClear());
afterAll(() => log.mockRestore());

/** The refusals logged since the last test, with their request ids. */
function refusals() {
	return log.mock.calls
		.filter(([, line]) => String(line).startsWith("Party request refused"))
		.map(([, line, fields]) => ({
			line: String(line),
			requestId: (fields as { requestId?: string } | undefined)?.requestId,
		}));
}

describe("Queue all", () => {
	test("on every playlist, and on all of them, the API takes the pick", async () => {
		signIn(leader);
		await post("/create");
		const groups = picker.pickGroups(await playlistsOnScreen(), 1);
		expect(groups.map((group) => group.playlist.id).sort()).toEqual(
			[...PLAYLIST_IDS].sort()
		);
		let all: readonly string[] = [];
		for (const group of groups) {
			const entryIds = queueAll([group]);
			expect(entryIds.length).toBeGreaterThan(0);
			const saved = await post("/selection", { entryIds, pick: "chosen" });
			expect({
				playlist: group.playlist.id,
				status: saved.response.status,
			}).toEqual({ playlist: group.playlist.id, status: 200 });
			expect(saved.data.party?.selection.entryIds).toEqual([...entryIds]);
			all = queueAll([group], all);
		}
		// Every band ticked, one after another, is still one queue the API takes.
		expect(all.length).toBeLessThanOrEqual(QUEUE_MAX_ENTRIES);
		const saved = await post("/selection", { entryIds: all, pick: "chosen" });
		expect(saved.response.status).toBe(200);
		expect(saved.data.party?.selection.entryIds).toHaveLength(all.length);
		expect(refusals()).toEqual([]);
	});
});

describe("A refused pick", () => {
	test("past the cap, it says how many fit and logs the failed path", async () => {
		signIn(leader);
		await post("/create");
		const entryIds = Array.from(
			{ length: QUEUE_MAX_ENTRIES + 1 },
			(_, index) => `missions:mvm_example_${index}.pop`
		);
		const refused = await post("/selection", { entryIds, pick: "chosen" });
		expect(refused.response.status).toBe(400);
		expect(refused.error).toBe(QUEUE_PICK_TOO_MANY);
		expect(refused.error).toContain(String(QUEUE_MAX_ENTRIES));
		expect(refusals().map(({ line }) => line)).toEqual([
			"Party request refused: POST /api/renown/party/selection, failed entryIds (too_big)",
		]);
		// The id the answer carries, so the line leads to its request.
		expect(refusals()[0]?.requestId).toBe(
			refused.response.headers.get("x-request-id") ?? "no id in the answer"
		);
	});

	test("with an unknown playlist, it says what to do and logs the failed path", async () => {
		signIn(leader);
		await post("/create");
		const refused = await post("/selection", {
			entryIds: ["missions:mvm_example.pop", "mars:mvm_example.pop"],
			pick: "chosen",
		});
		expect(refused.response.status).toBe(400);
		expect(refused.error).toBe(QUEUE_PICK_REFUSED);
		expect(refusals().map(({ line }) => line)).toEqual([
			"Party request refused: POST /api/renown/party/selection, failed entryIds.1 (invalid_format)",
		]);
		// The log names the path, never the value sent.
		expect(JSON.stringify(refusals())).not.toContain("mars");
	});
});

describe("Pings sent with the queue start", () => {
	test("odd readings never refuse the start: rounded, or no answer", async () => {
		database.seed("renown_server_heartbeats", [heartbeat()]);
		signIn(leader);
		await post("/create");
		const queued = await post("/queue", {
			pings: {
				"ap-southeast": 2500,
				"eu-central": 0.4,
				"us-east": 1999.6,
				// JSON has no NaN: the browser's JSON.stringify sends it as null.
				"us-west": JSON.parse(JSON.stringify(Number.NaN)) as null,
			},
		});
		expect(queued.error ?? "").toBe("");
		expect(queued.response.status).toBe(200);
		expect(refusals()).toEqual([]);
		const [ticket] = database.documents("renown_queue_tickets") as {
			pings: unknown;
		}[];
		expect(ticket?.pings).toEqual({
			"ap-southeast": null,
			"eu-central": null,
			"us-east": 2000,
			"us-west": null,
		});
		await post("/queue/leave");
		const zero = await post("/queue", {
			pings: { "eu-central": 0, "us-east": 2000 },
		});
		expect(zero.response.status).toBe(200);
	});
});
