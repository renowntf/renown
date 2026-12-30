"use client";

// Signs the merc out: this device's push goes first, then the session, then
// the copy of the account kept on this device.

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";
import { dropPush } from "@/lib/push/push-client";

export function useSignOut({
	offlineRefusal,
	onSignedOut,
}: {
	/** Says so and answers true when there is no connection. */
	offlineRefusal: () => boolean;
	/** Forgets the account's copy on this device. */
	onSignedOut: () => void;
}) {
	const router = useRouter();
	return async function signOut() {
		// The session lives on the server: signing out without a connection
		// would end nothing.
		if (offlineRefusal()) {
			return;
		}
		await dropPush();
		authClient.signOut({
			fetchOptions: {
				onSuccess: () => {
					onSignedOut();
					toast.success("Signed out");
					router.refresh();
				},
			},
		});
	};
}
