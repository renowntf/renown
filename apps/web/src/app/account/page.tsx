"use client";

// One account, every way in: an email with a password and one Steam account
// both lead to the same records. This page lists both, connects Steam to an
// email account, adds an email to a Steam account (joining an email account
// of the same person when its password is given), and words the answer the
// API sends back after connecting Steam (`?steam=<outcome>`). With Steam
// connected it also links GitHub and Discord (components/linked-accounts.tsx)
// and words how a link went (`?linked=<provider>`, with `error` on a failure).
// The link of a confirm mail ends here as well (`?confirmed=1`).
// The time zone of every time on the site, the notifications of this browser
// and the monthly report by email are set here too.

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { AccountWays } from "@/components/account-ways";
import { LinkedAccountsBlock } from "@/components/linked-accounts";
import Loader from "@/components/loader";
import { MailSetting } from "@/components/mail-setting";
import { SoloFrame } from "@/components/portal/solo-frame";
import { PrivateServerLink } from "@/components/private-server/private-server-link";
import { PushSetting } from "@/components/push-setting";
import {
	SessionCheckPage,
	sessionCheckFailed,
} from "@/components/shell/session-check";
import SteamSignInButton from "@/components/steam-sign-in-button";
import { TimeZoneSetting } from "@/components/time-zone-setting";
import { useSignOut } from "@/components/use-sign-out";
import {
	confirmedNote,
	isStandInEmail,
	type SteamOutcomeNote,
	steamOutcomeNote,
} from "@/lib/account-sign-in";
import { linkOutcomeNote } from "@/lib/account-links";
import { authClient } from "@/lib/auth-client";
import { isMercMarked } from "@/lib/merc-mark";
import {
	finishSignInWays,
	readSignInWays,
	type SignInWays,
} from "@/lib/read-sign-in-ways";
import { keepReturnPath } from "@/lib/return-path";
import { REPORT_HREF, SUPPORT_HREF } from "@/lib/site-links";
import { useAccountTimeZone } from "@/lib/time-zone/account";
import { useSession } from "@/lib/use-session";

const listAccounts = () => authClient.listAccounts();

// Only a merc with no email sees this form, so its scripts wait for them. The
// empty box keeps its place, so nothing below it moves.
const AddEmailForm = dynamic(() => import("@/components/add-email-form"), {
	loading: () => <div style={{ minHeight: 210 }} />,
	ssr: false,
});

export default function AccountPage() {
	const router = useRouter();
	const sessionCheck = useSession();
	const { data: session, isPending, refetch } = sessionCheck;
	useAccountTimeZone(sessionCheck);
	const [methods, setMethods] = useState<SignInWays | null>(null);
	const [note, setNote] = useState<SteamOutcomeNote | null>(null);

	// A merc of the last visit is most likely still signed in, so the ways are
	// asked for together with the session: one wait instead of two.
	const early = useRef<Promise<SignInWays> | null>(null);
	useEffect(() => {
		if (isMercMarked()) {
			early.current = readSignInWays(listAccounts);
		}
	}, []);

	const userId = session?.user.id ?? null;
	const loadMethods = useCallback(async () => {
		const asked = early.current;
		early.current = null;
		setMethods(await finishSignInWays(asked, listAccounts));
	}, []);

	useEffect(() => {
		if (userId) {
			loadMethods();
		}
	}, [loadMethods, userId]);

	// The answer of the Steam, link or confirm mail round trip is read once,
	// then left out of the address so a reload does not show it again.
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const found =
			steamOutcomeNote(params.get("steam")) ??
			confirmedNote(params.get("confirmed"), params.get("error")) ??
			linkOutcomeNote(params.get("linked"), params.get("error"));
		if (found) {
			setNote(found);
			for (const key of [
				"steam",
				"confirmed",
				"linked",
				"error",
				"error_description",
			]) {
				params.delete(key);
			}
			const rest = params.toString();
			window.history.replaceState(
				null,
				"",
				rest ? `/account?${rest}` : "/account"
			);
		}
	}, []);

	const signOut = useSignOut({
		onSignedOut: () => router.push("/"),
		userId,
	});

	if (isPending || (session?.user && !methods)) {
		return (
			<SoloFrame>
				<Loader />
			</SoloFrame>
		);
	}

	// The check got no answer: the merc may well be signed in.
	if (sessionCheckFailed(sessionCheck)) {
		return (
			<SoloFrame>
				<SessionCheckPage label="Account" onRetry={() => refetch()} />
			</SoloFrame>
		);
	}

	if (!session?.user) {
		return (
			<SoloFrame>
				<section
					aria-labelledby="renown-account-title"
					className="rn-paper rn-form rn-login"
				>
					<p className="rn-eyebrow">Service record</p>
					<h1 id="renown-account-title">Account</h1>
					{note ? (
						<p className="rn-account__note" data-good={note.good}>
							{note.text}
						</p>
					) : null}
					{note && !note.good ? (
						<>
							{note.report ? (
								<Link className="rn-btn rn-btn--go" href={REPORT_HREF}>
									Send a report
								</Link>
							) : (
								<SteamSignInButton label="Sign in with Steam" />
							)}
							<Link
								className="rn-textlink"
								href="/login"
								onClick={keepReturnPath}
							>
								Other ways to sign in
							</Link>
						</>
					) : (
						<>
							<p>Sign in to see how your account signs in.</p>
							<Link
								className="rn-btn rn-btn--go"
								href="/login"
								onClick={keepReturnPath}
							>
								Sign in
							</Link>
						</>
					)}
					<Link className="rn-textlink" href="/">
						Back to Play
					</Link>
				</section>
			</SoloFrame>
		);
	}

	const email = isStandInEmail(session.user.email) ? null : session.user.email;
	const ways = methods === "failed" ? null : methods;

	return (
		<SoloFrame>
			<section
				aria-labelledby="renown-account-title"
				className="rn-paper rn-form rn-login"
				data-testid="account-page"
			>
				<p className="rn-eyebrow">Service record</p>
				<h1 id="renown-account-title">Account</h1>
				{note ? (
					<p
						className="rn-account__note"
						data-good={note.good}
						data-testid="account-note"
						role="status"
					>
						{note.text}
					</p>
				) : null}
				{note?.report ? (
					<Link className="rn-textlink" href={REPORT_HREF}>
						Send a report
					</Link>
				) : null}

				<AccountWays
					email={email}
					onRetry={() => {
						setMethods(null);
						loadMethods();
					}}
					ways={ways}
				/>

				{ways && !ways.steamId ? (
					<>
						<p>
							Connect Steam to play and keep your rank. If that Steam account
							already has Renown records, they join this account.
						</p>
						<SteamSignInButton label="Connect Steam" link />
					</>
				) : null}

				{ways?.steamId ? <LinkedAccountsBlock onNote={setNote} /> : null}

				{ways && !ways.email ? (
					<>
						<h2>Add an email</h2>
						<p>
							Sign in with an email as well as Steam. If the email already has a
							Renown account, enter its password and the two become one.
						</p>
						<AddEmailForm
							isThere={async () => {
								const now = await readSignInWays(listAccounts);
								return now !== "failed" && now.email;
							}}
							onAdded={(line) => {
								setNote({ good: true, text: line });
								refetch();
								loadMethods();
							}}
						/>
					</>
				) : null}

				<TimeZoneSetting saved={session.user.timeZone ?? null} />

				<PushSetting userId={session.user.id} />

				{/* A new address is another setting: it starts unconfirmed. */}
				<MailSetting email={email} key={email} />

				{ways?.steamId ? <PrivateServerLink /> : null}
				<Link className="rn-textlink" href="/account/history">
					History: XP, bars, items and tokens
				</Link>
				<Link className="rn-textlink" href="/account/security">
					Security: two-step sign-in and passkeys
				</Link>
				<Link className="rn-textlink" href="/account/tickets">
					Your support tickets
				</Link>
				<Link className="rn-textlink" href={SUPPORT_HREF}>
					Chat with support
				</Link>

				<button className="rn-btn" onClick={signOut} type="button">
					Sign out
				</button>
				<Link className="rn-textlink" href="/">
					Back to Play
				</Link>
			</section>
		</SoloFrame>
	);
}
