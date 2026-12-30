"use client";

// A Sign out button: ends the session (lib/sign-out.ts) and says how it went.

import { toast } from "sonner";

import { endSession } from "@/lib/sign-out";

export function useSignOut({
	offlineRefusal,
	onSignedOut,
	userId,
}: {
	/** Says so and answers true when there is no connection. */
	offlineRefusal?: () => boolean;
	/** Leaves the screens of the merc who was signed in. */
	onSignedOut: () => void;
	userId: string | null;
}) {
	return async function signOut() {
		// The session lives on the server: signing out without a connection
		// would end nothing.
		if (offlineRefusal?.()) {
			return;
		}
		try {
			await endSession(userId);
		} catch (error) {
			toast.error((error as Error).message);
			return;
		}
		onSignedOut();
		toast.success("Signed out");
	};
}
