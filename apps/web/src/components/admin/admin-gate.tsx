"use client";

// The admin portal's door, around every page under /admin. A visitor gets
// none of it: nothing renders while the staff read is pending, and the
// site's not-found view unless the API answers GET /api/renown/admin/me
// with 200 and a staff role. The pages mount after that answer, inside the
// shell, and each checks its own area (admin-staff-context.tsx).

import type { StaffMe } from "@renown/game-data";
import { notFound } from "next/navigation";
import { type ComponentType, type ReactNode, useEffect, useState } from "react";

import { type AdminFetch, readStaffMe } from "./admin-api";
import { StaffContext } from "./admin-staff-context";

export type AdminGateState =
	| { status: "pending" }
	| { status: "refused" }
	| { me: StaffMe; status: "open" };

export type AdminFrame = ComponentType<{ children: ReactNode; me: StaffMe }>;

const PENDING: AdminGateState = { status: "pending" };

const browserFetch: AdminFetch = (input, init) => fetch(input, init);

/** Asks the API who is signed in. Only a staff answer opens the portal. */
export async function readAdminGate(
	fetchMe: AdminFetch,
	signal?: AbortSignal
): Promise<AdminGateState> {
	const me = await readStaffMe(fetchMe, signal);
	return me ? { me, status: "open" } : { status: "refused" };
}

/** One staff read per visit to the portal. */
export function useAdminGate(
	fetchMe: AdminFetch = browserFetch
): AdminGateState {
	const [state, setState] = useState<AdminGateState>(PENDING);
	useEffect(() => {
		const controller = new AbortController();
		// readAdminGate never rejects: every failure is a refused state.
		readAdminGate(fetchMe, controller.signal).then((next) => {
			if (!controller.signal.aborted) {
				setState(next);
			}
		});
		return () => controller.abort();
	}, [fetchMe]);
	return state;
}

export function AdminGateView({
	children,
	frame: Frame,
	state,
}: Readonly<{
	children: ReactNode;
	frame: AdminFrame;
	state: AdminGateState;
}>) {
	if (state.status === "pending") {
		return null;
	}
	if (state.status === "refused") {
		notFound();
	}
	return (
		<StaffContext.Provider value={state.me}>
			<Frame me={state.me}>{children}</Frame>
		</StaffContext.Provider>
	);
}

export function AdminGate({
	children,
	frame,
}: Readonly<{ children: ReactNode; frame: AdminFrame }>) {
	return (
		<AdminGateView frame={frame} state={useAdminGate()}>
			{children}
		</AdminGateView>
	);
}
