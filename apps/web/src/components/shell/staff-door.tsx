"use client";

// The staff's way into /admin from the game (staff-door.css): a shield left
// of the bell in the top bar, drawn for an admin or a mod only, wearing the
// number of chat reports that wait. The number is read once when the bar is
// drawn, again when the tab comes back into view and after staff cleared
// something in the portal (admin-desk.tsx), never on a timer; the API decides
// on every call who may read it. A refusal shows no number and gives the
// shield a rest (staff-rest.ts). A phone has no room for it: there the system
// menu's Admin row is the way in.

import { parseAdminOverview, staffRoleOf } from "@renown/game-data";
import { useEffect, useState } from "react";

import { adminRead } from "../admin/admin-api";
import { STAFF_COUNTS_EVENT } from "../admin/admin-desk";
import { AdminGlyph } from "../admin/admin-glyphs";
import { restStaff, staffRests } from "../admin/staff-rest";

import "../../styles/notifications.css";
import "../../styles/shell/staff-door.css";

/** The chat reports that wait for staff; 0 until the API has answered. */
function useWaitingReports(enabled: boolean): number {
	const [reports, setReports] = useState(0);
	useEffect(() => {
		if (!enabled) {
			return;
		}
		let controller: AbortController | null = null;
		const read = () => {
			if (document.visibilityState !== "visible" || staffRests()) {
				return;
			}
			controller?.abort();
			controller = new AbortController();
			const { signal } = controller;
			adminRead("/api/renown/admin/overview", parseAdminOverview, signal).then(
				(answer) => {
					if (signal.aborted) {
						return;
					}
					if ("data" in answer) {
						setReports(answer.data.reports);
					} else if (answer.refused) {
						setReports(0);
						restStaff();
					}
				}
			);
		};
		read();
		document.addEventListener("visibilitychange", read);
		window.addEventListener(STAFF_COUNTS_EVENT, read);
		return () => {
			controller?.abort();
			document.removeEventListener("visibilitychange", read);
			window.removeEventListener(STAFF_COUNTS_EVENT, read);
		};
	}, [enabled]);
	return reports;
}

export function StaffDoor({
	role,
}: Readonly<{
	/** The session's role as the sign-in gave it; anything else draws nothing. */
	role: unknown;
}>) {
	const staff = staffRoleOf(role) !== null;
	const reports = useWaitingReports(staff);
	if (!staff) {
		return null;
	}
	return (
		<a
			aria-label={
				reports > 0
					? `Admin, ${reports} ${reports === 1 ? "report waits" : "reports wait"}`
					: "Admin"
			}
			className="nt-bell__button rn-staffdoor"
			data-testid="staff-door"
			href="/admin"
			title="Admin"
		>
			<AdminGlyph name="team" />
			{reports > 0 ? (
				<span className="rn-count nt-bell__count">
					{reports > 99 ? "99+" : String(reports)}
				</span>
			) : null}
		</a>
	);
}
