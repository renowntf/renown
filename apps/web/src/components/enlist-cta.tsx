"use client";

// The call to action on pages that are otherwise plain HTML, such as the
// Season 0 page. Before the servers open it asks people to enlist; after, to
// play, on the lobby (PLAY_PATH). It reads the same gate as the Play screen, so one setting on the API
// changes every page.

import { PLAY_PATH, SERVERS_CLOSED } from "@renown/game-data";
import Link from "next/link";

import { useEnlistment } from "./enlistment";

/** A link that says Enlist before the servers open and Play after. */
export function PlayOrEnlistLink({
	className,
	enlistLabel = "Enlist now",
	playLabel = "Play now",
}: {
	className?: string;
	enlistLabel?: string;
	playLabel?: string;
}) {
	const gate = useEnlistment(null, true);
	return (
		<Link
			className={className}
			data-play-open={gate.open}
			href={gate.open ? PLAY_PATH : "/enlist"}
		>
			{gate.open ? playLabel : enlistLabel}
		</Link>
	);
}

/** The three steps to get in: to the list before the opening, to a match after. */
export function JoinSteps() {
	const gate = useEnlistment(null, true);
	if (gate.open) {
		return (
			<ol>
				<li>
					<b>Sign in with Steam</b> on renown.tf, so your progress follows you.
				</li>
				<li>
					<b>Pick a playlist</b> on Play and press the big button. TF2 opens and
					drops you in.
				</li>
				<li>
					<b>Bring friends.</b> Up to ten mercs a server. The robots have plenty
					to go around.
				</li>
			</ol>
		);
	}
	return (
		<ol>
			<li>
				<b>Sign in with Steam</b> on renown.tf. That puts you on the list, with
				a recruit number to prove it.
			</li>
			<li>
				<b>Say where you play</b> on the Enlist page.
			</li>
			<li>
				<b>{SERVERS_CLOSED}.</b> Leave an email if you want to be told when they
				open.
			</li>
		</ol>
	);
}
