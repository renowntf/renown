"use client";

// The admin portal's door, around every page under /admin. A visitor gets
// none of it: nothing renders while the staff read is pending, and the
// site's not-found view unless the API answers GET /api/renown/admin/me
// with 200 and a staff role. Staff whose second step is missing get the page
// that asks for it (admin-step-page.tsx). The pages mount after the answer,
// inside the shell, and each checks its own area (admin-staff-context.tsx).

import type { StaffMe } from "@renown/game-data";
import { notFound } from "next/navigation";
import {
	type ComponentType,
	type ReactNode,
	useCallback,
	useEffect,
	useState,
} from "react";

import { STAFF_STEP_EVENT } from "@/lib/second-step";

import { type AdminFetch, readStaffMe } from "./admin-api";
import { StaffContext } from "./admin-staff-context";
import { AdminStepPage } from "./admin-step-page";

export type AdminGateState =
	| { status: "pending" }
	| { status: "refused" }
	| { status: "step"; step: "needed" | "setup" }
	| { me: StaffMe; status: "open" };

export type AdminFrame = ComponentType<{ children: ReactNode; me: StaffMe }>;

const PENDING: AdminGateState = { status: "pending" };

const browserFetch: AdminFetch = (input, init) => fetch(input, init);

/** Asks the API who is signed in. Only a staff answer opens the portal. */
export async function readAdminGate(
	fetchMe: AdminFetch,
	signal?: AbortSignal
): Promise<AdminGateState> {
	const answer = await readStaffMe(fetchMe, signal);
	if (!answer) {
		return { status: "refused" };
	}
	return "me" in answer
		? { me: answer.me, status: "open" }
		: { status: "step", step: answer.step };
}

/** One staff read per visit to the portal, and one more each time a step was
 * passed or a page was refused for want of one. */
export function useAdminGate(fetchMe: AdminFetch = browserFetch): {
	readAgain: () => void;
	state: AdminGateState;
} {
	const [state, setState] = useState<AdminGateState>(PENDING);
	const [reads, setReads] = useState(0);
	const readAgain = useCallback(() => setReads((count) => count + 1), []);
	useEffect(() => {
		window.addEventListener(STAFF_STEP_EVENT, readAgain);
		return () => window.removeEventListener(STAFF_STEP_EVENT, readAgain);
	}, [readAgain]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `reads` asks again
	useEffect(() => {
		const controller = new AbortController();
		// readAdminGate never rejects: every failure is a refused state.
		readAdminGate(fetchMe, controller.signal).then((next) => {
			if (!controller.signal.aborted) {
				setState(next);
			}
		});
		return () => controller.abort();
	}, [fetchMe, reads]);
	return { readAgain, state };
}

export function AdminGateView({
	children,
	frame: Frame,
	onPassed,
	state,
}: Readonly<{
	children: ReactNode;
	frame: AdminFrame;
	/** Called once the missing step was passed. */
	onPassed?: () => void;
	state: AdminGateState;
}>) {
	if (state.status === "pending") {
		return null;
	}
	if (state.status === "refused") {
		notFound();
	}
	if (state.status === "step") {
		return <AdminStepPage onPassed={onPassed} step={state.step} />;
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
	const { readAgain, state } = useAdminGate();
	return (
		<AdminGateView frame={frame} onPassed={readAgain} state={state}>
			{children}
		</AdminGateView>
	);
}
