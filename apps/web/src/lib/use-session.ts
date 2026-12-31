"use client";

import { useEffect, useSyncExternalStore } from "react";

import { authClient } from "./auth-client";
import { isOtherMerc, meetMerc } from "./page-merc";

const never = () => () => undefined;

/**
 * Who is signed in, for a page the server drew first. The server never knows,
 * so it draws "checking". The answer can come back before the browser has
 * taken that page over; shown at once, the two would differ and React would
 * throw the whole page away and draw it again (#322). So it stays "checking"
 * until then.
 *
 * It is "checking" too once another merc has signed in from another tab: the
 * page still holds the last one's things and loads again (page-merc.ts).
 */
export function useSession(): ReturnType<typeof authClient.useSession> {
	const session = authClient.useSession();
	const userId = session.data?.user.id ?? null;
	useEffect(() => {
		meetMerc(userId);
	}, [userId]);
	const other = useSyncExternalStore(
		never,
		() => isOtherMerc(userId),
		() => false
	);
	const takenOver = useSyncExternalStore(
		never,
		() => true,
		() => false
	);
	return takenOver && !other
		? session
		: { ...session, data: null, error: null, isPending: true };
}
