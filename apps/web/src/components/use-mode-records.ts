"use client";

// Mode records on Records: GET /api/renown/mode-records, each mode's records
// of all time and of the last seven days (game-data mode-records.ts), both
// asked for at once so the screen knows which span has a row before it
// offers it. Each answer is read by parseModeRecords, so a malformed one
// never reaches the screen. An API from before mode records answers 404.

import { env } from "@renown/env/web";
import {
	type ModeRecordSpan,
	type ModeRecordsAnswer,
	parseModeRecords,
} from "@renown/game-data";
import { useEffect, useState } from "react";

export type ModeRecordsLoad =
	| { data: null; status: "loading" | "missing" | "error" | "offline" }
	| {
			data: Readonly<Record<ModeRecordSpan, ModeRecordsAnswer>>;
			status: "ready";
	  };

type SpanLoad =
	| { data: null; status: "missing" | "error" | "offline" }
	| { data: ModeRecordsAnswer; status: "ready" };

async function askSpan(
	span: ModeRecordSpan,
	signal: AbortSignal
): Promise<SpanLoad | null> {
	const url = new URL("/api/renown/mode-records", env.NEXT_PUBLIC_SERVER_URL);
	url.searchParams.set("span", span);
	let response: Response;
	try {
		response = await fetch(url, {
			cache: "no-store",
			credentials: "include",
			signal,
		});
	} catch (error) {
		if (error instanceof Error && error.name === "AbortError") {
			return null;
		}
		return {
			data: null,
			status: error instanceof TypeError ? "offline" : "error",
		};
	}
	if (response.status === 404) {
		return { data: null, status: "missing" };
	}
	const data = response.ok
		? parseModeRecords(await response.json().catch(() => null))
		: null;
	return data ? { data, status: "ready" } : { data: null, status: "error" };
}

async function askRecords(
	signal: AbortSignal
): Promise<ModeRecordsLoad | null> {
	const [all, week] = await Promise.all([
		askSpan("all", signal),
		askSpan("week", signal),
	]);
	if (!(all && week)) {
		return null;
	}
	if (all.status !== "ready") {
		return all;
	}
	if (week.status !== "ready") {
		return week;
	}
	return { data: { all: all.data, week: week.data }, status: "ready" };
}

/** Both spans' mode records, asked for once when the screen opens. */
export function useModeRecords(): ModeRecordsLoad {
	const [load, setLoad] = useState<ModeRecordsLoad>({
		data: null,
		status: "loading",
	});
	useEffect(() => {
		const controller = new AbortController();
		askRecords(controller.signal)
			.then((answer) => {
				if (answer && !controller.signal.aborted) {
					setLoad(answer);
				}
			})
			.catch(() => {
				// askSpan answers every failure itself.
			});
		return () => controller.abort();
	}, []);
	return load;
}
