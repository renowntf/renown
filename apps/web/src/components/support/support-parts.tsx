"use client";

// What the player's support pages share (app/support, app/account/tickets):
// the sheet they stand on, the sign-in step of a visitor, and what stands in
// a page's place when a read failed. ShowMore is under the control room's
// list of tickets too.

import Link from "next/link";
import { type ReactNode, useState } from "react";

import { SkelLines } from "@/components/skeleton-bars";
import SteamSignInButton from "@/components/steam-sign-in-button";

import "../../styles/support.css";

export function SupportSheet({
	children,
	kicker,
	title,
}: Readonly<{ children: ReactNode; kicker: string; title: string }>) {
	return (
		<section
			aria-labelledby="renown-support-title"
			className="rn-paper rn-form rn-form--wide"
		>
			<p className="rn-eyebrow">{kicker}</p>
			<h1 id="renown-support-title">{title}</h1>
			{children}
		</section>
	);
}

/** For a visitor who is not signed in. `after` says how to come back here:
 * signing in ends on Play or the account page. */
export function SupportSignIn({
	after,
	why,
}: Readonly<{ after: string; why: string }>) {
	return (
		<div className="sup-signin" data-testid="support-sign-in">
			<p>{why}</p>
			<SteamSignInButton label="Sign in with Steam" />
			<Link className="rn-textlink" href="/login">
				Sign in with an email
			</Link>
			<p>{after}</p>
			<Link className="rn-textlink" href="/report">
				Cannot sign in? Send a report without an account
			</Link>
		</div>
	);
}

/** The page's shape while the answer is on the way. */
export function SupportWait() {
	return (
		<SkelLines height={40} label="Loading" widths={["100%", "72%", "100%"]} />
	);
}

/** Why a read failed, in the API's words, and a way to read again. */
export function SupportFailed({
	onRetry,
	text,
}: Readonly<{ onRetry: () => void; text: string }>) {
	return (
		<div className="sup-failed" role="alert">
			<p className="rn-field__error">{text}</p>
			<button className="rn-btn rn-btn--sm" onClick={onRetry} type="button">
				Try again
			</button>
		</div>
	);
}

/** Under a list that goes on: how many are here, and the next page. */
export function ShowMore({
	onMore,
	shown,
}: Readonly<{ onMore: () => Promise<void>; shown: number }>) {
	const [busy, setBusy] = useState(false);
	return (
		<div className="sup-failed" data-testid="tickets-more">
			<p>{shown} shown. There are more.</p>
			<button
				className="rn-btn rn-btn--sm"
				disabled={busy}
				onClick={async () => {
					setBusy(true);
					await onMore();
					setBusy(false);
				}}
				type="button"
			>
				Show more
			</button>
		</div>
	);
}
