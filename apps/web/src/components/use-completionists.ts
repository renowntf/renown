"use client";

// The Completionists board on Records: GET COMPLETIONISTS_PATH, the mercs
// who cleared the most of the missions in rotation now (game-data
// completionists.ts). The answer is read by parseCompletionists, so a
// malformed one never reaches the screen. Any failure leaves the board out.

import { env } from "@renown/env/web";
import {
	COMPLETIONISTS_PATH,
	type CompletionistsAnswer,
	parseCompletionists,
} from "@renown/game-data";
import { useEffect, useState } from "react";

export type CompletionistsLoad =
	| { data: null; status: "loading" | "error" | "offline" }
	| { data: CompletionistsAnswer; status: "ready" };

async function askBoard(
	signal: AbortSignal
): Promise<CompletionistsLoad | null> {
	let response: Response;
	try {
		response = await fetch(
			new URL(COMPLETIONISTS_PATH, env.NEXT_PUBLIC_SERVER_URL),
			{
				cache: "no-store",
				credentials: "include",
				signal,
			}
		);
	} catch (error) {
		if (error instanceof Error && error.name === "AbortError") {
			return null;
		}
		return {
			data: null,
			status: error instanceof TypeError ? "offline" : "error",
		};
	}
	const data = response.ok
		? parseCompletionists(await response.json().catch(() => null))
		: null;
	return data ? { data, status: "ready" } : { data: null, status: "error" };
}

/** The Completionists board, asked for once when the screen opens. */
export function useCompletionists(): CompletionistsLoad {
	const [load, setLoad] = useState<CompletionistsLoad>({
		data: null,
		status: "loading",
	});
	useEffect(() => {
		const controller = new AbortController();
		askBoard(controller.signal)
			.then((answer) => {
				if (answer && !controller.signal.aborted) {
					setLoad(answer);
				}
			})
			.catch(() => {
				// askBoard answers every failure itself.
			});
		return () => controller.abort();
	}, []);
	return load;
}
