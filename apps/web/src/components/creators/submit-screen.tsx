"use client";

// renown.tf/creators/submit: a creator sends a Workshop item of theirs, and
// reads staff's answer to the ones before.

import {
	creatorHref,
	type Submission,
	type SubmissionsAnswer,
	workshopItemUrl,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

import { LinkSteamPanel } from "@/components/link-steam-panel";
import Loader from "@/components/loader";
import {
	SessionCheckPage,
	sessionCheckFailed,
} from "@/components/shell/session-check";
import SteamSignInButton from "@/components/steam-sign-in-button";
import { keepReturnPath } from "@/lib/return-path";
import { zoneDay } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import { useSession } from "@/lib/use-session";

import { ItemPicture } from "./creator-parts";
import { readSubmissions, type SubmitAnswer } from "./creators-api";
import { SubmitForm } from "./submit-form";

import "../../styles/creators.css";

const STATUS_LABEL: Readonly<Record<Submission["status"], string>> = {
	accepted: "Accepted",
	declined: "Declined",
	open: "Waits for staff",
};

function OwnItem({
	item,
	steamId,
}: Readonly<{ item: Submission; steamId: string }>) {
	const zone = useTimeZone();
	return (
		<li data-status={item.status}>
			<ItemPicture image={item.image} />
			<div>
				<p className="cr-own__head">
					<a
						href={workshopItemUrl(item.workshopId)}
						rel="noopener noreferrer"
						target="_blank"
					>
						{item.title}
					</a>
					<span className="rn-tag cr-own__status">
						{STATUS_LABEL[item.status]}
					</span>
				</p>
				<p>
					Sent {zoneDay(item.sentAt, zone)}
					{item.answeredAt
						? `, answered ${zoneDay(item.answeredAt, zone)}`
						: null}
				</p>
				{item.reason ? (
					<p className="cr-own__reason">
						<b>Staff wrote:</b> {item.reason}
					</p>
				) : null}
				{item.status === "accepted" ? (
					<Link href={creatorHref(steamId) as Route}>Your creator page</Link>
				) : null}
			</div>
		</li>
	);
}

function Signed({
	answer,
	onSent,
	userId,
}: Readonly<{
	answer: SubmissionsAnswer;
	onSent: (answer: SubmissionsAnswer) => void;
	userId: string;
}>) {
	return (
		<>
			<SubmitForm key={userId} onSent={onSent} userId={userId} />
			{answer.submissions.length > 0 ? (
				<section aria-labelledby="cr-own" className="cr-part">
					<h2 id="cr-own">Your items</h2>
					<ul className="cr-own" data-testid="submit-own">
						{answer.submissions.map((item) => (
							<OwnItem item={item} key={item.id} steamId={answer.steamId} />
						))}
					</ul>
				</section>
			) : null}
		</>
	);
}

export function SubmitScreen() {
	const sessionCheck = useSession();
	const { data: session, isPending, refetch } = sessionCheck;
	const userId = session?.user.id ?? null;
	const [read, setRead] = useState<SubmitAnswer | null>(null);
	const [turn, setTurn] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: turn reads again
	useEffect(() => {
		if (!userId) {
			return;
		}
		const controller = new AbortController();
		readSubmissions(controller.signal).then((answer) => {
			if (!controller.signal.aborted) {
				setRead(answer);
			}
		});
		return () => controller.abort();
	}, [turn, userId]);

	let body: ReactNode;
	if (isPending || (userId && !read)) {
		body = <Loader />;
	} else if (sessionCheckFailed(sessionCheck)) {
		// No answer is not a guest: the merc may well be signed in.
		body = (
			<SessionCheckPage label="Submit an item" onRetry={() => refetch()} />
		);
	} else if (!userId) {
		body = (
			// Either way to sign in comes back here (lib/return-path.ts).
			// biome-ignore lint/a11y/noStaticElementInteractions: it only notes the page
			<div className="cr-guest" onClickCapture={keepReturnPath}>
				<p>Sign in with the Steam account that published the item.</p>
				<SteamSignInButton label="Sign in with Steam" />
				<Link className="rn-textlink" href="/login">
					Other ways to sign in
				</Link>
			</div>
		);
	} else if (read?.kind === "steam") {
		body = <LinkSteamPanel feature="creators" />;
	} else if (read?.kind === "ready") {
		body = (
			<Signed
				answer={read.answer}
				onSent={(answer) => setRead({ answer, kind: "ready" })}
				userId={userId}
			/>
		);
	} else {
		body = (
			<>
				<p className="rn-field__error" role="alert">
					{read?.error}
				</p>
				<button
					className="rn-btn"
					onClick={() => {
						setRead(null);
						setTurn(turn + 1);
					}}
					type="button"
				>
					Try again
				</button>
			</>
		);
	}

	return (
		<section
			aria-labelledby="renown-submit-title"
			className="rn-paper rn-form rn-form--wide cr"
		>
			<p className="rn-eyebrow">Steam Workshop</p>
			<h1 id="renown-submit-title">Submit an item</h1>
			<p>
				Send a TF2 map or another item you published on the Workshop. Staff look
				at each one. An accepted item goes on your creator page.
			</p>
			{body}
		</section>
	);
}
