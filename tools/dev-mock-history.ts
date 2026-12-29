// The account history in the mock API (see dev-mock-api.ts). Example data
// only.
//
//   GET /api/renown/account/history                 the example merc's own
//   GET /api/renown/admin/players/:steamId/history  the same, for staff
//   MOCK_HISTORY=empty|closed|unlinked  no lines, the API down (503), or an
//                                       account without Steam (409)

import {
	type AccountHistory,
	HISTORY_PAGE,
	type HistoryKind,
	type HistoryLine,
	historyKind,
	historyWay,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";

const OWN = "/api/renown/account/history";
const STAFF = /^\/api\/renown\/admin\/players\/\d{17}\/history$/;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type Example = readonly [
	amount: number,
	kind: HistoryKind,
	name: string,
	reason: string,
	source: string,
];

/** EXAMPLE DATA: one evening, newest first. The days before repeat it. */
const EVENING: readonly Example[] = [
	[1240, "xp", "XP", "Played on Decoy", "missions-sg"],
	[2, "bars", "Australium bars", "Gold bar found in a match", "missions-sg"],
	[-1, "tokens", "Fireball Spell", "Used on Decoy", "missions-sg"],
	[1, "tokens", "Heavy Token", "Found on Decoy", "missions-sg"],
	[300, "xp", "XP", "Contract: Coal Town courier", "Contracts"],
	[-18, "bars", "Australium bars", "Bought Mann Co. Cap", "Store"],
	[1, "items", "Mann Co. Cap", "Bought Mann Co. Cap", "Store"],
	[75, "xp", "XP", "Daily duty, day 3", "Daily duty"],
	[5, "bars", "Australium bars", "Daily duty", "Daily duty"],
	[1, "items", "Contract Medal", "Contract done", "Contracts"],
	[860, "xp", "XP", "Played on Coal Town", "expeditions-sg"],
];

function exampleLines(now: number): HistoryLine[] {
	return Array.from({ length: 6 }, (_, day) =>
		EVENING.map(([amount, kind, name, reason, source], index) => ({
			amount,
			at: new Date(now - day * DAY - (index + 1) * 0.3 * HOUR).toISOString(),
			id: `example.${day}.${index}`,
			kind,
			name,
			reason,
			source,
		}))
	).flat();
}

export function handleMockHistory(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	const { pathname, searchParams } = new URL(request.url);
	if (pathname !== OWN && !STAFF.test(pathname)) {
		return null;
	}
	if (!signedIn) {
		return refuse("Sign in first", 401);
	}
	const mode = process.env.MOCK_HISTORY;
	if (mode === "closed") {
		return refuse("The account history is not available right now", 503);
	}
	if (mode === "unlinked" && pathname === OWN) {
		return refuse("Connect Steam to see your history", 409);
	}
	const now = Date.now();
	const kind = historyKind(searchParams.get("kind"));
	const way = historyWay(searchParams.get("way"));
	const found = (mode === "empty" ? [] : exampleLines(now)).filter(
		(line) =>
			(kind === null || line.kind === kind) &&
			(way === null || line.amount > 0 === (way === "gained"))
	);
	const from = Number(searchParams.get("before") ?? 0) || 0;
	const end = from + HISTORY_PAGE;
	const history: AccountHistory = {
		lines: found.slice(from, end),
		next: found.length > end ? String(end) : null,
		since: new Date(now - 6 * DAY).toISOString(),
		totals:
			mode === "empty"
				? { bars: 0, items: 0, xp: 0 }
				: { bars: 47, items: 23, xp: 184_250 },
	};
	return ok(history);
}
