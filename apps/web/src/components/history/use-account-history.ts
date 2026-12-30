"use client";

import { env } from "@renown/env/web";
import { type AccountHistory, parseAccountHistory } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import { noteRefusedRead } from "@/lib/second-step";

type Answer =
	| { error: string; path: string; status: number }
	| { history: AccountHistory; path: string };

async function readHistory(path: string, signal: AbortSignal): Promise<Answer> {
	const failed = (status: number): Answer => ({
		error: "Could not load the history. Try again.",
		path,
		status,
	});
	try {
		const response = await fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal,
		});
		const body: unknown = await response.json().catch(() => null);
		const history = response.ok ? parseAccountHistory(body) : null;
		if (history) {
			return { history, path };
		}
		// Staff whose second step ran out are asked for it (lib/second-step).
		noteRefusedRead(response.status, body);
		return failed(response.status);
	} catch {
		return failed(0);
	}
}

export interface HistoryRead {
	/** The status of a read that failed (0: no answer), or null. */
	failed: { error: string; status: number } | null;
	/** The page asked for, or the one before while that is on its way. */
	history: AccountHistory | null;
	reload: () => void;
	waiting: boolean;
}

/** Reads a page of an account history; `path` null reads nothing yet. */
export function useAccountHistory(path: string | null): HistoryRead {
	const [answer, setAnswer] = useState<Answer | null>(null);
	const [turn, setTurn] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: turn reads again
	useEffect(() => {
		if (path === null) {
			return;
		}
		const controller = new AbortController();
		readHistory(path, controller.signal).then((next) => {
			if (!controller.signal.aborted) {
				setAnswer(next);
			}
		});
		return () => controller.abort();
	}, [path, turn]);
	const reload = useCallback(() => {
		setAnswer(null);
		setTurn((value) => value + 1);
	}, []);
	const waiting = answer?.path !== path;
	return {
		failed: answer && "error" in answer && !waiting ? answer : null,
		history: answer && "history" in answer ? answer.history : null,
		reload,
		waiting,
	};
}
