// Timed mission records of the mock API (see dev-mock-api.ts). EXAMPLE DATA
// ONLY: every merc, run and time here is made up for previews, built the
// same way each time from a fixed seed. Nothing of it may reach the app.
//
//   MOCK_TIMER=closed   answer 404, as an API from before timed records does
//   MOCK_TIMER=empty    the boards exist but nobody has a time yet
//
// Six example missions on up to three tracks each, about 125 example runs
// over the last 50 days, and 61 example mercs. Season 0 started 30 days ago,
// so the all-time boards and the Season 0 boards differ. The signed-in
// example merc ("Example Merc") is in about one run in twelve, a little slower than most.
//
// The parts: dev-mock-timer-runs.ts (the example world) and
// dev-mock-timer-boards.ts (the answers worked out from it).

import type { TimerBoard, TimerRanking } from "../packages/game-data/src/index";
import {
	isTimerCategory,
	isTimerTrack,
	TIMER_ALL_TIME,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { mockBirthdayPublic } from "./dev-mock-birthday";
import { mockInRegion } from "./dev-mock-regions";
import {
	boardOf,
	feedEntries,
	indexAnswer,
	invalidRuns,
	playerAnswer,
	rankingRows,
	rowOf,
	runDetail,
} from "./dev-mock-timer-boards";
import { ME, timerMode } from "./dev-mock-timer-runs";

function countParam(
	value: string | null,
	fallback: number,
	max: number
): number {
	const parsed = Number(value);
	return Number.isInteger(parsed) && parsed >= 0
		? Math.min(parsed, max)
		: fallback;
}

const PLAYER_PATH = /^\/players\/([^/]+)$/;
const RUN_PATH = /^\/runs\/([^/]+)$/;

/** Answers a timer request, or null when the path is another one. */
export function handleMockTimer(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	const { pathname, searchParams } = new URL(request.url);
	if (!pathname.startsWith("/api/renown/timer")) {
		return null;
	}
	if (timerMode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	const path = pathname.slice("/api/renown/timer".length);
	if (path === "" || path === "/") {
		return ok(indexAnswer(signedIn));
	}
	if (path === "/recent") {
		return ok({
			entries: feedEntries(countParam(searchParams.get("limit"), 20, 50)),
		});
	}
	if (path === "/board") {
		const missionId = searchParams.get("missionId") ?? "";
		const track = searchParams.get("track");
		const category = searchParams.get("category");
		const period = searchParams.get("period") || TIMER_ALL_TIME;
		const entry = boardOf(
			missionId,
			isTimerTrack(track) ? track : "mission",
			isTimerCategory(category) ? category : "any",
			period
		);
		if (!entry) {
			return refuse("No such board", 404);
		}
		const offset = countParam(searchParams.get("offset"), 0, 10_000);
		const limit = countParam(searchParams.get("limit"), 25, 100) || 25;
		const region = searchParams.get("region");
		const rows = entry.rows
			.filter((row) =>
				row.squad.some((merc) => mockInRegion(merc.steamId, region))
			)
			.map((row, index) => ({ ...row, place: index + 1 }));
		const mercs = [...entry.best.keys()].filter((id) =>
			mockInRegion(id, region)
		);
		const answer: TimerBoard = {
			category: isTimerCategory(category) ? category : "any",
			finishers: mercs.length,
			missionId,
			period,
			rows: rows.slice(offset, offset + limit),
			total: rows.length,
			track: entry.route.track,
			you:
				signedIn && mockInRegion(ME.steamId, region)
					? rowOf(entry, ME.steamId)
					: null,
		};
		return ok(answer);
	}
	if (path === "/invalid") {
		const track = searchParams.get("track");
		const category = searchParams.get("category");
		return ok(
			invalidRuns(
				searchParams.get("missionId") ?? "",
				isTimerTrack(track) ? track : "mission",
				isTimerCategory(category) ? category : "any",
				searchParams.get("period") || TIMER_ALL_TIME
			)
		);
	}
	if (path === "/ranking") {
		const period = searchParams.get("period") || TIMER_ALL_TIME;
		const region = searchParams.get("region");
		const rows = rankingRows(period)
			.filter((row) => mockInRegion(row.steamId, region))
			.map((row, index) => ({ ...row, place: index + 1 }));
		const offset = countParam(searchParams.get("offset"), 0, 10_000);
		const limit = countParam(searchParams.get("limit"), 50, 100) || 50;
		const answer: TimerRanking = {
			period,
			ranked: rows.length,
			rows: rows.slice(offset, offset + limit),
			you: signedIn
				? (rows.find((row) => row.steamId === ME.steamId) ?? null)
				: null,
		};
		return ok(answer);
	}
	const playerMatch = path.match(PLAYER_PATH);
	if (playerMatch) {
		const steamId = decodeURIComponent(playerMatch[1] ?? "");
		const answer = playerAnswer(steamId);
		// A merc's public answer also says whether it is their birthday.
		return answer
			? ok({ ...answer, ...mockBirthdayPublic(steamId) })
			: refuse("No timed runs", 404);
	}
	const runMatch = path.match(RUN_PATH);
	if (runMatch) {
		const answer = runDetail(decodeURIComponent(runMatch[1] ?? ""));
		return answer ? ok(answer) : refuse("No such run", 404);
	}
	return refuse("Not in the mock API", 404);
}
