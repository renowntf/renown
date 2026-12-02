import { env } from "@renown/env/server";

// Before the servers open, Renown takes sign-ups only (RENOWN_PLAY=closed).
// This file is the one place that decides who may play. It reads the setting
// on every call and treats anything but "open" as closed, so a missing or
// mistyped value never opens the doors.

/** True when everyone may play. */
export function playIsOpen(): boolean {
	return env.RENOWN_PLAY === "open";
}

/**
 * True when this visitor may play: everyone once play is open, and before
 * that only an admin, who has to be able to test the way in.
 */
export function mayPlay(session: { user: unknown } | null): boolean {
	return (
		playIsOpen() ||
		(session?.user as { role?: unknown } | undefined)?.role === "admin"
	);
}

/**
 * The server list without the addresses to join by. The page still shows
 * which servers are up and how full they are.
 */
export function withoutConnectAddress<
	Server extends { connectAddress: string | null },
>(servers: readonly Server[]): Server[] {
	return servers.map((server) => ({ ...server, connectAddress: null }));
}
