"use client";

// The signed-in merc's own history (/account/history). The session is read
// in the browser, as /account does.

import Link from "next/link";

import Loader from "@/components/loader";
import {
	SessionCheckPage,
	sessionCheckFailed,
} from "@/components/shell/session-check";
import SteamSignInButton from "@/components/steam-sign-in-button";
import { keepReturnPath } from "@/lib/return-path";
import { useAccountTimeZone } from "@/lib/time-zone/account";
import { useSession } from "@/lib/use-session";
import { AccountHistoryView } from "./account-history";

export function OwnHistory() {
	const sessionCheck = useSession();
	const { data: session, isPending, refetch } = sessionCheck;
	useAccountTimeZone(sessionCheck);
	if (session) {
		return (
			<AccountHistoryView
				api="/api/renown/account/history"
				base="/account/history"
				keep="renown.account-history"
				key={session.user.id}
				noSteam={
					<>
						<p>
							Your history is kept with your Steam account. Connect Steam to see
							it.
						</p>
						<SteamSignInButton label="Connect Steam" link />
					</>
				}
			/>
		);
	}
	if (isPending) {
		return <Loader />;
	}
	// No answer is not a guest: the merc may well be signed in.
	if (sessionCheckFailed(sessionCheck)) {
		return <SessionCheckPage label="History" onRetry={() => refetch()} />;
	}
	return (
		<>
			<p>Sign in to see your history.</p>
			<Link
				className="rn-btn rn-btn--go"
				href="/login"
				onClick={keepReturnPath}
			>
				Sign in
			</Link>
		</>
	);
}
