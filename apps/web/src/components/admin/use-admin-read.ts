"use client";

// One staff read for one panel: the parsed answer, whether the last read
// failed, and a way to read again. A read again keeps the answer on the page
// until the new one is in; `current` is false while that answer is another
// address's (another merc, another page of rows).

import { useCallback, useEffect, useState } from "react";

import { adminRead } from "./admin-api";
import { useRefreshTurn } from "./admin-refresh";

export interface AdminRead<T> {
	/** The answer is the one for the address asked for now. */
	current: boolean;
	data: T | null;
	failed: boolean;
	reload: () => void;
}

/** `path` null reads nothing (the account may not open it). `parse` lives
 *  outside the component, so it is the same function every time. */
export function useAdminRead<T>(
	path: string | null,
	parse: (value: unknown) => T | null
): AdminRead<T> {
	const turn = useRefreshTurn();
	const [own, setOwn] = useState(0);
	const [data, setData] = useState<T | null>(null);
	const [dataPath, setDataPath] = useState<string | null>(null);
	/** The address whose last read failed. */
	const [failedPath, setFailedPath] = useState<string | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: turn and own read again
	useEffect(() => {
		if (path === null) {
			return;
		}
		const controller = new AbortController();
		const { signal } = controller;
		adminRead(path, parse, signal).then((answer) => {
			if (signal.aborted) {
				return;
			}
			if ("data" in answer) {
				setData(answer.data);
				setDataPath(path);
			}
			setFailedPath("error" in answer ? path : null);
		});
		return () => controller.abort();
	}, [own, parse, path, turn]);
	const reload = useCallback(() => {
		setFailedPath(null);
		setOwn((value) => value + 1);
	}, []);
	return {
		current: data !== null && dataPath === path,
		data,
		failed: failedPath !== null && failedPath === path,
		reload,
	};
}
