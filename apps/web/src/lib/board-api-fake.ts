// Tests only: a stand-in API for the per-board gate. It answers the gate's
// kinds, the maps with runs, the timed missions, the mercs with a page and
// the runs from a small state, and counts what was asked. Example data only.

import {
	type BoardKindId,
	emptyRunTotals,
	MERC_PAGES_PATH,
	NO_BOARD_KINDS,
	RECORDS_GATE_PATH,
} from "@renown/game-data";

export interface BoardApiState {
	kinds: readonly BoardKindId[];
	/** Maps with one run each. */
	maps: readonly string[];
	/** Mercs with a records page. */
	mercs: readonly string[];
	/** Missions with one timed clear each (track "mission"). */
	missions: readonly string[];
	/** Timed runs that exist. */
	runs: readonly string[];
}

const RUN_PATH = /^\/api\/renown\/timer\/runs\/(.+)$/;

export const EMPTY_BOARDS: BoardApiState = {
	kinds: [],
	maps: [],
	mercs: [],
	missions: [],
	runs: [],
};

/** A record row as the API answers it, for one timed clear. */
function recordRow(runId: string) {
	return {
		finishedAt: "2026-12-08T00:00:00.000Z",
		place: 1,
		points: 100,
		runId,
		splitsMs: [60_000],
		squad: [{ displayName: "Merc", steamId: "76561198000000001" }],
		timeMs: 60_000,
	};
}

/** The body the API answers at a path, or null for a 404. */
export function boardApiBody(path: string, state: BoardApiState): unknown {
	const url = new URL(path, "http://api.test");
	const kinds = Object.fromEntries(
		Object.keys(NO_BOARD_KINDS).map((kind) => [
			kind,
			state.kinds.includes(kind as BoardKindId),
		])
	);
	const answers: Record<string, () => unknown> = {
		"/api/renown/stats/maps": () => ({
			generatedAt: "2026-12-08T00:00:00.000Z",
			maps: state.maps.map((map) => ({ ...emptyRunTotals(), map, runs: 1 })),
			total: { ...emptyRunTotals(), runs: state.maps.length },
		}),
		"/api/renown/timer": () => ({
			missions: state.missions.map((missionId, index) => ({
				finishers: 1,
				mapId: "mvm_mannworks",
				missionId,
				record: recordRow(`srv:r${index}`),
				title: missionId,
				track: "mission",
				waves: 6,
			})),
			seasonId: "season-1",
		}),
		[MERC_PAGES_PATH]: () => {
			const ids = (url.searchParams.get("ids") ?? "").split(",");
			return { mercs: ids.filter((id) => state.mercs.includes(id)) };
		},
		[RECORDS_GATE_PATH]: () => ({ kinds, open: state.kinds.length > 0 }),
	};
	const answer = answers[url.pathname];
	if (answer) {
		return answer();
	}
	const run = RUN_PATH.exec(url.pathname)?.[1];
	return run && state.runs.includes(decodeURIComponent(run))
		? { runId: decodeURIComponent(run) }
		: null;
}

/** A fetch that answers from the state; `asked` lists every path. */
export function boardApi(state: BoardApiState) {
	const asked: string[] = [];
	const fetchApi = (input: URL | string) => {
		const url = new URL(input.toString());
		asked.push(`${url.pathname}${url.search}`);
		const body = boardApiBody(url.toString(), state);
		return Promise.resolve(
			body === null
				? Response.json({ error: "Not found" }, { status: 404 })
				: Response.json(body)
		);
	};
	return { asked, fetchApi };
}
