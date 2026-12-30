"use client";

// What waits for staff, over every page of the portal: the reports that
// wait, the mutes in force and the newest staff actions
// (GET /api/renown/admin/overview). The side menu, the strip and the
// Overview page all read the one answer. It is asked for when the portal
// opens, when the tab comes back into view and after staff did something,
// never on a timer.

import { type AdminOverview, parseAdminOverview } from "@renown/game-data";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useState,
} from "react";

import { adminRead } from "./admin-api";
import { wakeStaff } from "./staff-rest";

/** Said on the window after a count changed, for the shield in the top bar
 *  (components/shell/staff-door.tsx). */
export const STAFF_COUNTS_EVENT = "rn:staff-counts";

export interface AdminDesk {
	failed: boolean;
	overview: AdminOverview | null;
	/** Reads again; call it after a report, a mute or a role changed. */
	refresh: () => void;
}

const DeskContext = createContext<AdminDesk>({
	failed: false,
	overview: null,
	refresh: () => undefined,
});

export function useDesk(): AdminDesk {
	return useContext(DeskContext);
}

export function AdminDeskProvider({
	children,
}: Readonly<{ children: ReactNode }>) {
	const [overview, setOverview] = useState<AdminOverview | null>(null);
	const [failed, setFailed] = useState(false);
	const [turn, setTurn] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: turn reads again
	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		adminRead("/api/renown/admin/overview", parseAdminOverview, signal).then(
			(answer) => {
				if (signal.aborted) {
					return;
				}
				if ("data" in answer) {
					setOverview(answer.data);
					if (wakeStaff()) {
						window.dispatchEvent(new Event(STAFF_COUNTS_EVENT));
					}
				}
				setFailed("error" in answer);
			}
		);
		return () => controller.abort();
	}, [turn]);
	useEffect(() => {
		const onShow = () => {
			if (document.visibilityState === "visible") {
				setTurn((value) => value + 1);
			}
		};
		document.addEventListener("visibilitychange", onShow);
		return () => document.removeEventListener("visibilitychange", onShow);
	}, []);
	const refresh = useCallback(() => {
		setTurn((value) => value + 1);
		window.dispatchEvent(new Event(STAFF_COUNTS_EVENT));
	}, []);
	return (
		<DeskContext.Provider value={{ failed, overview, refresh }}>
			{children}
		</DeskContext.Provider>
	);
}
