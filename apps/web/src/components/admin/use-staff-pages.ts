"use client";

// A long staff list for one panel, as useAdminRead is for a short one: the
// pages that are open as one list (staff-pages.ts), whether the last read
// failed, and ways to read again and to open a page more. `path` stays the
// same for as long as the panel is there.

import { useCallback, useEffect, useRef, useState } from "react";

import { adminRead } from "./admin-api";
import { useRefreshTurn } from "./admin-refresh";
import { pagePath, readStaffPages, type StaffPage } from "./staff-pages";

export interface StaffPages<P> {
	data: P | null;
	failed: boolean;
	reload: () => void;
	/** Ends when the page is there, or when it could not be read. */
	showMore: () => Promise<void>;
}

/** `parse` lives outside the component, as for useAdminRead. */
export function useStaffPages<P extends StaffPage>(
	path: string,
	parse: (value: unknown) => P | null
): StaffPages<P> {
	const turn = useRefreshTurn();
	const [data, setData] = useState<P | null>(null);
	const [failed, setFailed] = useState(false);
	const opened = useRef(1);
	const reading = useRef<AbortController | null>(null);
	const read = useCallback(async () => {
		// Only the newest read counts.
		reading.current?.abort();
		const controller = new AbortController();
		reading.current = controller;
		const answer = await readStaffPages(
			(after) => adminRead(pagePath(path, after), parse, controller.signal),
			opened.current
		);
		if (controller.signal.aborted) {
			return;
		}
		if ("data" in answer) {
			setData(answer.data);
		}
		setFailed("error" in answer);
	}, [parse, path]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: turn reads again
	useEffect(() => {
		read();
		return () => reading.current?.abort();
	}, [read, turn]);
	const reload = useCallback(() => {
		setFailed(false);
		read();
	}, [read]);
	const showMore = useCallback(async () => {
		opened.current += 1;
		await read();
	}, [read]);
	return { data, failed, reload, showMore };
}
