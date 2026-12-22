"use client";

import { useSyncExternalStore } from "react";

import { authClient } from "./auth-client";

const never = () => () => undefined;

/**
 * Who is signed in, for a page the server drew first. The server never knows,
 * so it draws "checking". The answer can come back before the browser has
 * taken that page over; shown at once, the two would differ and React would
 * throw the whole page away and draw it again (#322). So it stays "checking"
 * until then.
 */
export function useSession(): ReturnType<typeof authClient.useSession> {
	const session = authClient.useSession();
	const takenOver = useSyncExternalStore(
		never,
		() => true,
		() => false
	);
	return takenOver
		? session
		: { ...session, data: null, error: null, isPending: true };
}
