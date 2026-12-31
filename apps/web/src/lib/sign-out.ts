// Ends the session of this browser, the same way for every Sign out on the
// site. What the browser keeps for the merc, the wallet this page has read, the
// saved record and the notifications, goes only once the session has ended: a
// sign-out that did not work leaves them as they were.

import { forgetMyCosmetics } from "@/components/cosmetics/my-cosmetics";
import { forgetPlayer } from "@/components/offline";

import { authClient } from "./auth-client";
import { forgetPageMerc } from "./page-merc";
import { dropPush } from "./push/push-client";

const FAILED = "Signing out did not work. Try again.";
const OFFLINE = "You are offline. Signing out needs a connection.";

interface SignOutParts {
	dropPush: () => Promise<void>;
	forget: (userId: string) => void;
	forgetWallet: () => void;
	isOnline: () => boolean;
	signOut: () => Promise<{ error: unknown }>;
}

const browserParts: SignOutParts = {
	dropPush,
	forget: forgetPlayer,
	forgetWallet: forgetMyCosmetics,
	isOnline: () => navigator.onLine,
	signOut: () => authClient.signOut(),
};

async function isEnded(signOut: SignOutParts["signOut"]): Promise<boolean> {
	try {
		return !(await signOut()).error;
	} catch {
		return false;
	}
}

/** Throws an Error with words for the person when the session did not end. */
export async function endSession(
	userId: string | null,
	parts: SignOutParts = browserParts
): Promise<void> {
	if (!parts.isOnline()) {
		throw new Error(OFFLINE);
	}
	if (!(await isEnded(parts.signOut))) {
		throw new Error(FAILED);
	}
	parts.forgetWallet();
	forgetPageMerc();
	if (userId) {
		parts.forget(userId);
	}
	await parts.dropPush();
}
