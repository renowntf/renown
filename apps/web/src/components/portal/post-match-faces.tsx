"use client";

// What the post-match plate says in each state (post-match-queue.tsx lays
// it out): the band's word, the big line, one plain line under it that says
// what happens next, the clock, the squad and the buttons. Every line is
// built from the API's answer, so it never promises what the rules do not
// do. Rules: lobby-and-queue.mdx "After a run".

import {
	AUTO_QUEUE_COUNTDOWN_SECONDS,
	type PostMatchRematchMember,
	type PostMatchRequeue,
	rematchReadyLabel,
} from "@renown/game-data";
import type { ReactNode } from "react";

import {
	type PostMatchView,
	plainLine,
} from "@/lib/post-match/post-match-view";
import type { PostMatchHandle } from "@/lib/post-match/use-post-match";
import { LinkSteamPanel } from "../link-steam-panel";
import {
	Button,
	Clock,
	clockOf,
	Fuse,
	Members,
	type PostMatchTone,
	playlistLabel,
} from "./post-match-parts";

/** What the plate shows in one state: the parts the two variants lay out. */
export interface Face {
	actions: ReactNode;
	body: ReactNode;
	kicker: string;
	note: ReactNode;
	stub: ReactNode;
	title: ReactNode;
	tone: PostMatchTone;
}

/** What every face is built from. */
interface FaceInput {
	handle: PostMatchHandle;
	/** The playlist's name for the band, or "Next match". */
	kicker: string;
	/** The playlist's name, when the API named one. */
	list: string | null;
	/** Why the last countdown stopped or failed, one line. */
	settled: string | null;
	/** The player skipped a ready check that still runs for the others. */
	skipped: boolean;
	variant: "end" | "card";
}

const SKIPPED = "You skipped the ready check";

function AgainButton({ handle, variant }: FaceInput) {
	return (
		<Button
			busy={handle.busy === "queueAgain"}
			className="pmq-again"
			go
			onClick={() => void handle.queueAgainNow()}
			variant={variant}
		>
			Queue again
		</Button>
	);
}

function Searching() {
	return (
		<span className="pmq-status" role="status">
			<span aria-hidden="true" className="pmq-lamp" />
			Searching
		</span>
	);
}

/** Who the countdown queues, and how to stop it. A party's countdown is its
 * leader's: a member cannot stop it. */
function countdownNote(requeue: PostMatchRequeue | null): string {
	const party = requeue?.party ?? null;
	if (!party) {
		return "Auto-queue is on: you queue again when the count ends. Cancel stops it.";
	}
	if (party.youLead) {
		return `Auto-queue is on: you queue your party of ${party.size} when the count ends. Cancel stops it.`;
	}
	return `${party.leaderName} queues the party of ${party.size} when the count ends. Leave the party to stay out.`;
}

/**
 * A count inside words that a screen reader reads out when they change. The
 * count changes every second, so it is left out of that; it can still be read.
 */
function Count({ children }: { children: ReactNode }) {
	return (
		<span aria-live="off" role="timer">
			{children}
		</span>
	);
}

function countdownFace({ handle, kicker, list, variant }: FaceInput): Face {
	const { busy, countdown, requeue } = handle;
	const left = countdown ?? 0;
	const card = variant === "card";
	return {
		actions: requeue?.canCancel ? (
			<Button
				busy={busy === "cancel"}
				className="pmq-cancel"
				onClick={() => void handle.cancel()}
				variant={variant}
			>
				Cancel
			</Button>
		) : null,
		body: null,
		// The plate's stub says "Queuing in 7"; the card's picture shows only
		// the number, so the card's title says it.
		kicker: card ? kicker : "Next match",
		note: countdownNote(requeue),
		stub: (
			<span className="pmq-timer" role="timer">
				<small>Queuing in</small>
				<Clock text={String(left)} />
				<span className="sr-only">{`Queuing in ${left} seconds`}</span>
				{requeue ? <Fuse endsAt={requeue.dueAt} key={requeue.dueAt} /> : null}
			</span>
		),
		title: card ? (
			<Count>{`Queuing in ${left}`}</Count>
		) : (
			(list ?? "Next match")
		),
		tone: "gold",
	};
}

/** The ready check's big line: a question until the player answered. */
function rematchTitle(me: PostMatchRematchMember | null): string {
	return me?.ready ? "You are in" : "Play again together?";
}

/** One line on what the ready check does for this player right now. */
function rematchNote(
	handle: PostMatchHandle,
	me: PostMatchRematchMember | null
): ReactNode {
	const { countdown, rematch, state } = handle;
	// A merc still on the run's server plays on there either way; readying
	// puts them in the party, which stays theirs once they leave it.
	if (me?.stayed) {
		return me.ready
			? "You play on here. Everyone who is ready becomes one party when all answer or the timer ends."
			: "You play on here with the crew. Ready up to stay one party after that.";
	}
	if (me?.ready) {
		const waiting =
			rematch?.members.filter(
				(member) => !(member.left || member.ready || member.stayed)
			).length ?? 0;
		return waiting > 0
			? `Waiting for ${waiting} more. You go on as one party when they answer or the timer ends.`
			: "Everyone is in. Going on as one party.";
	}
	// Auto-queue keeps counting behind the ready check until the player
	// readies: say so, or the lone queue comes as a surprise.
	if (countdown !== null) {
		return (
			<>
				Auto-queue sends you in alone in <Count>{`${countdown} s`}</Count>.
				Ready up to go with the squad instead.
			</>
		);
	}
	if (state?.queued) {
		return "You are searching alone right now. Ready up to switch to the squad.";
	}
	return "Ready up and you queue as one party with everyone else who is ready.";
}

function RematchActions({ handle, variant }: FaceInput) {
	const me = handle.rematch?.members.find((member) => member.you) ?? null;
	if (!me || me.left) {
		return null;
	}
	return (
		<>
			{me.ready ? (
				<span className="pmq-status is-ready" role="status">
					Ready
				</span>
			) : (
				<Button
					busy={handle.busy === "ready"}
					className="pmq-ready"
					go
					onClick={() => void handle.ready()}
					variant={variant}
				>
					Ready up
				</Button>
			)}
			<Button
				busy={handle.busy === "leave"}
				className="pmq-leave"
				onClick={() => void handle.leave()}
				small
				variant={variant}
			>
				{me.ready ? "Back out" : "Skip"}
			</Button>
		</>
	);
}

function rematchFace(input: FaceInput): Face {
	const { handle, kicker, variant } = input;
	const { rematch, rematchSecondsLeft } = handle;
	const me = rematch?.members.find((member) => member.you) ?? null;
	const seconds = rematchSecondsLeft ?? 0;
	return {
		actions: <RematchActions {...input} />,
		body: rematch ? <Members rematch={rematch} /> : null,
		// The card's picture holds only the clock: its count goes up top.
		kicker: variant === "card" && rematch ? rematchReadyLabel(rematch) : kicker,
		note: rematchNote(handle, me),
		stub: rematch ? (
			<span className="pmq-timer" role="timer">
				<b className="pmq-count">{rematchReadyLabel(rematch)}</b>
				<Clock text={clockOf(seconds)} />
				<span className="sr-only">{`${seconds} seconds to ready up`}</span>
				<Fuse endsAt={rematch.endsAt} key={rematch.endsAt} />
			</span>
		) : null,
		title: rematchTitle(me),
		tone: "green",
	};
}

function splitFace(input: FaceInput): Face {
	const { handle, kicker, settled } = input;
	const { rematch } = handle;
	const formed = rematch?.state === "formed";
	let actions: ReactNode = null;
	if (handle.state?.queued) {
		actions = <Searching />;
	} else if (handle.queueAgain.available) {
		actions = <AgainButton {...input} />;
	}
	return {
		actions,
		body: rematch ? <Members rematch={rematch} /> : null,
		kicker,
		note: plainLine(rematch?.outcome ?? settled),
		stub: (
			<span className="rn-stamp pmq-stamp">{formed ? "Formed" : "Closed"}</span>
		),
		title: "Ready check done",
		tone: formed ? "green" : "ink",
	};
}

const AUTO_HINT = `queue again ${AUTO_QUEUE_COUNTDOWN_SECONDS} seconds after each run`;

const FACES: Record<PostMatchView, (input: FaceInput) => Face> = {
	again: (input) => ({
		actions: input.handle.queueAgain.available ? (
			<AgainButton {...input} />
		) : null,
		body: null,
		kicker: "Next match",
		note: input.skipped ? SKIPPED : plainLine(input.settled),
		stub: null,
		title: input.list ?? "Queue again",
		tone: "red",
	}),
	closed: ({ handle, kicker, settled }) => ({
		actions: null,
		body: null,
		kicker,
		note: settled ?? handle.queueAgain.reason ?? "Servers are closed right now",
		stub: <span className="rn-stamp pmq-stamp">Closed</span>,
		title: "Servers closed",
		tone: "ink",
	}),
	countdown: countdownFace,
	off: ({ handle, kicker, settled, skipped }) => ({
		actions: null,
		body: null,
		kicker,
		note:
			(skipped ? SKIPPED : null) ??
			plainLine(settled) ??
			handle.queueAgain.reason ??
			(handle.autoQueue ? `You ${AUTO_HINT}.` : `Turn it on to ${AUTO_HINT}.`),
		stub: null,
		title: handle.autoQueue ? "Auto-queue is on" : "Auto-queue is off",
		tone: "ink",
	}),
	queued: ({ handle, kicker, skipped }) => ({
		actions: <Searching />,
		body: handle.requeue?.party ? (
			<p className="pmq-line">{`Party of ${handle.requeue.party.size}`}</p>
		) : null,
		kicker,
		note: skipped ? SKIPPED : null,
		stub: null,
		title: "In the queue",
		tone: "blu",
	}),
	rematch: rematchFace,
	split: splitFace,
	unlinked: () => ({
		actions: null,
		body: <LinkSteamPanel feature="queue" />,
		kicker: "Next match",
		note: null,
		stub: null,
		title: "Link Steam to queue",
		tone: "ink",
	}),
};

export function faceOf(
	view: PostMatchView,
	handle: PostMatchHandle,
	variant: "end" | "card"
): Face {
	const { queueAgain, rematch, requeue } = handle;
	const list =
		playlistLabel(requeue?.playlistId) ??
		playlistLabel(rematch?.playlistId) ??
		playlistLabel(queueAgain.playlistId) ??
		playlistLabel(handle.state?.run?.playlistId);
	const settled =
		requeue && requeue.state !== "pending" ? requeue.message : null;
	return FACES[view]({
		handle,
		kicker: list ?? "Next match",
		list,
		settled,
		skipped:
			rematch?.state === "open" &&
			rematch.members.some((member) => member.you && member.left),
		variant,
	});
}
