"use client";

// The admin page's door. A visitor gets none of the Season control room: the
// page renders nothing while the admin config read is pending, and the site's
// not-found view unless the API answers it with 200. The API's answer is the
// only check here; the room and its panels mount after that 200.

import { env } from "@renown/env/web";
import type { RenownAdminConfig } from "@renown/game-data";
import { notFound } from "next/navigation";
import { type ComponentType, useEffect, useState } from "react";

export type AdminGateState =
	| { status: "pending" }
	| { status: "refused" }
	| { config: RenownAdminConfig; status: "open" };

export type AdminConfigFetch = (
	input: URL,
	init: RequestInit
) => Promise<Response>;

export type AdminRoom = ComponentType<{ initialConfig: RenownAdminConfig }>;

const PENDING: AdminGateState = { status: "pending" };
const REFUSED: AdminGateState = { status: "refused" };

const browserFetch: AdminConfigFetch = (input, init) => fetch(input, init);

/**
 * Asks the API for the admin config. Only a 200 opens the room; any other
 * status, an unreadable body or a network error keeps it shut.
 */
export async function readAdminGate(
	fetchConfig: AdminConfigFetch,
	signal?: AbortSignal
): Promise<AdminGateState> {
	try {
		const response = await fetchConfig(
			new URL("/api/renown/admin/config", env.NEXT_PUBLIC_SERVER_URL),
			{ cache: "no-store", credentials: "include", signal }
		);
		if (response.status !== 200) {
			return REFUSED;
		}
		const config = (await response.json()) as RenownAdminConfig;
		return { config, status: "open" };
	} catch {
		return REFUSED;
	}
}

/** One admin config read per visit to the page. */
export function useAdminGate(
	fetchConfig: AdminConfigFetch = browserFetch
): AdminGateState {
	const [state, setState] = useState<AdminGateState>(PENDING);
	useEffect(() => {
		const controller = new AbortController();
		// readAdminGate never rejects: every failure is a refused state.
		readAdminGate(fetchConfig, controller.signal).then((next) => {
			if (!controller.signal.aborted) {
				setState(next);
			}
		});
		return () => controller.abort();
	}, [fetchConfig]);
	return state;
}

export function AdminGateView({
	room: Room,
	state,
}: Readonly<{ room: AdminRoom; state: AdminGateState }>) {
	if (state.status === "pending") {
		return null;
	}
	if (state.status === "refused") {
		notFound();
	}
	return <Room initialConfig={state.config} />;
}

export function AdminGate({ room }: Readonly<{ room: AdminRoom }>) {
	return <AdminGateView room={room} state={useAdminGate()} />;
}
