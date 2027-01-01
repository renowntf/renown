"use client";

// The admin portal's door, around every page under /admin. A visitor gets
// none of it: nothing renders while the staff read is pending, and the
// site's not-found view unless the API answers GET /api/renown/admin/me
// with 200 and a staff role. Staff whose second step is missing get the page
// that asks for it (admin-step-page.tsx). When the API does not answer, the
// page says so and can be tried again; a portal that is open stays open. The
// pages mount after the answer, inside the shell, and each checks its own
// area (admin-staff-context.tsx).

import type { StaffMe } from "@renown/game-data";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
	type ComponentType,
	type ReactNode,
	useCallback,
	useEffect,
	useState,
} from "react";

import { STAFF_STEP_EVENT } from "@/lib/second-step";

import { SoloFrame } from "../portal/solo-frame";
import { type AdminFetch, readStaffMe } from "./admin-api";
import { StaffContext } from "./admin-staff-context";
import { AdminStepPage } from "./admin-step-page";

export type AdminGateState =
	| { status: "pending" }
	| { status: "refused" }
	| { status: "unanswered" }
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
	if ("unknown" in answer) {
		return { status: "unanswered" };
	}
	return "me" in answer
		? { me: answer.me, status: "open" }
		: { status: "step", step: answer.step };
}

/** What the gate shows after a read. One that got no answer never closes an
 * open portal, with what somebody typed in it. */
export function nextGate(
	shown: AdminGateState,
	read: AdminGateState
): AdminGateState {
	return read.status === "unanswered" && shown.status === "open" ? shown : read;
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
		// readAdminGate never rejects: every failure is a state of its own.
		readAdminGate(fetchMe, controller.signal).then((next) => {
			if (!controller.signal.aborted) {
				setState((shown) => nextGate(shown, next));
			}
		});
		return () => controller.abort();
	}, [fetchMe, reads]);
	return { readAgain, state };
}

/** The API did not answer. It may be anyone who asks, so it says no more. */
function Unanswered({ onRetry }: Readonly<{ onRetry?: () => void }>) {
	return (
		<SoloFrame testId="admin-unanswered">
			<section
				aria-labelledby="admin-unanswered-title"
				className="rn-paper rn-form rn-login"
			>
				<h1 id="admin-unanswered-title">This page did not load</h1>
				<p role="alert">The server did not answer. Try again in a moment.</p>
				<button className="rn-btn rn-btn--blu" onClick={onRetry} type="button">
					Try again
				</button>
				<Link className="rn-textlink" href="/">
					Back to Play
				</Link>
			</section>
		</SoloFrame>
	);
}

export function AdminGateView({
	children,
	frame: Frame,
	onPassed,
	onRetry,
	state,
}: Readonly<{
	children: ReactNode;
	frame: AdminFrame;
	/** Called once the missing step was passed. */
	onPassed?: () => void;
	/** Asks the API again after it did not answer. */
	onRetry?: () => void;
	state: AdminGateState;
}>) {
	if (state.status === "pending") {
		return null;
	}
	if (state.status === "refused") {
		notFound();
	}
	if (state.status === "unanswered") {
		return <Unanswered onRetry={onRetry} />;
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
		<AdminGateView
			frame={frame}
			onPassed={readAgain}
			onRetry={readAgain}
			state={state}
		>
			{children}
		</AdminGateView>
	);
}
