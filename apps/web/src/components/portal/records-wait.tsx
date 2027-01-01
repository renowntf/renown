"use client";

// What a records page shows while the answer it is about is on its way or
// did not come: bars, or why it is not here and another try. An answer with
// nothing in it ("missing", or no rows) shows nothing, as a board does
// (board-gate.tsx).

import { type AskedStatus, loadFailed } from "../use-asked";
import { RecordWait } from "./record-wait";

export interface WaitLoad {
	/** Asks the API again after a failure. */
	retry: () => void;
	status: AskedStatus;
}

/** The first of the answers a page needs that is not in; null when all are. */
export function firstWait(...loads: readonly WaitLoad[]): WaitLoad | null {
	return loads.find((load) => load.status !== "ready") ?? null;
}

/** One way to ask again for every answer of `loads` that failed. */
export function retryFailed(loads: readonly WaitLoad[]): () => void {
	return () => {
		for (const load of loads) {
			if (loadFailed(load.status)) {
				load.retry();
			}
		}
	};
}

/** True while there is something to say: on its way, or failed. */
export function waits(
	load: WaitLoad
): load is WaitLoad & { status: "error" | "loading" | "offline" } {
	return load.status !== "ready" && load.status !== "missing";
}

export function RecordsWait({
	load,
	what,
}: {
	load: WaitLoad | null;
	/** What is missing, after "Could not load": "the ranking". */
	what: string;
}) {
	return load && waits(load) ? (
		<RecordWait
			record={{ retry: load.retry, state: load.status }}
			what={what}
		/>
	) : null;
}
