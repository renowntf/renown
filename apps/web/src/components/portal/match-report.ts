// Reads one run report (GET /api/renown/match) for app/match/page.tsx. The
// page opens as the run ends, so a run that is not there yet is asked for
// again, and so is an answer that failed or got lost on the way.

import { STEAM_REQUIRED_STATUS } from "@renown/game-data";

/** What came of it: the report's raw answer, or why there is none. */
export type MatchReport =
	| { answer: unknown; kind: "ready" }
	/** Only its signed-in merc may read it. */
	| { kind: "sign-in" }
	/** The account has no Steam connected, and runs are kept by Steam account. */
	| { kind: "steam" }
	/** The API has no such run for this merc. */
	| { kind: "missing" }
	/** The API could not be reached, or could not answer. */
	| { kind: "failed" };

const TRIES = 8;
const WAIT_MS = 500;

const pause = () => new Promise<void>((done) => setTimeout(done, WAIT_MS));

/** One request; "again" for an answer that may be another one in a moment. */
async function ask(
	url: string,
	signal: AbortSignal
): Promise<{ again: boolean; report: MatchReport }> {
	try {
		const response = await fetch(url, { credentials: "include", signal });
		if (response.ok) {
			const answer: unknown = await response.json();
			return { again: false, report: { answer, kind: "ready" } };
		}
		if (response.status === 401) {
			return { again: false, report: { kind: "sign-in" } };
		}
		if (response.status === STEAM_REQUIRED_STATUS) {
			return { again: false, report: { kind: "steam" } };
		}
		if (response.status === 404) {
			return { again: true, report: { kind: "missing" } };
		}
		// Too many requests or a server fault passes; another refusal stands.
		return response.status === 429 || response.status >= 500
			? { again: true, report: { kind: "failed" } }
			: { again: false, report: { kind: "missing" } };
	} catch {
		return { again: true, report: { kind: "failed" } };
	}
}

/** The report, after at most TRIES requests. Null once `signal` aborts. */
export async function readMatchReport(
	url: string,
	signal: AbortSignal,
	wait: () => Promise<void> = pause
): Promise<MatchReport | null> {
	for (let attempt = 1; ; attempt++) {
		const { again, report } = await ask(url, signal);
		if (signal.aborted) {
			return null;
		}
		if (!again || attempt === TRIES) {
			return report;
		}
		await wait();
	}
}
