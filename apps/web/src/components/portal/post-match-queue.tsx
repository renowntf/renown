"use client";

// After a run: the next match. One component, two places. On the end screen
// (/match, variant "end", app/match/page.tsx) a ticket plate stands at the
// bottom right over the map, beside the squad, as the lobby's order sheet
// does; on a phone it is the bar under the squad with one green button, as
// the lobby's order dock. On every other screen it is a card in the
// notification stack (variant "card", renown-portal.tsx), the match-found
// card's plate. It shows the auto-queue countdown, the queue, Queue again
// and "Continue with this lobby". All data and actions come from
// usePostMatch (lib/post-match); this file only lays them out and never
// fetches. Rules: lobby-and-queue.mdx "After a run".
//
// Markup hooks for the styles (post-match.css): root `.pmq` with data-state
// (post-match-view.ts), data-auto, data-tone and data-variant; children
// pmq-toggle, pmq-timer, pmq-clock, pmq-cancel, pmq-again, pmq-members,
// pmq-member[data-ready][data-left][data-stayed], pmq-count, pmq-ready,
// pmq-leave and pmq-note.

import { type PostMatchRequeue, rematchReadyLabel } from "@renown/game-data";
import type { ReactNode } from "react";

import {
	cardShows,
	type PostMatchView,
} from "@/lib/post-match/post-match-view";
import {
	type PostMatchHandle,
	usePostMatch,
} from "@/lib/post-match/use-post-match";
import { LinkSteamPanel } from "../link-steam-panel";
import {
	AutoToggle,
	Button,
	Clock,
	clockOf,
	Fuse,
	Members,
	PlaylistMark,
	type PostMatchTone,
	playlistLabel,
	useClosedRun,
	useFolded,
	usePlateHeight,
} from "./post-match-parts";

import "../../styles/post-match.css";
import "../../styles/post-match-lobby.css";
import "../../styles/post-match-card.css";

export interface PostMatchQueueProps {
	/** Signed in and online. */
	enabled: boolean;
	/** End screen: the run on screen. The plate shows for the latest run only. */
	runId?: string | null;
	/** "end": the plate on the end screen; "card": the plate in the stack. */
	variant: "end" | "card";
}

/** What the plate shows in one state: the parts the two variants lay out. */
interface Face {
	actions: ReactNode;
	body: ReactNode;
	kicker: string;
	note: string | null;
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
	variant: "end" | "card";
}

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

/** A party's countdown is its leader's: a member cannot stop it. */
function partyNote(party: PostMatchRequeue["party"]): string | null {
	if (!party) {
		return null;
	}
	if (party.youLead) {
		return `You queue your party of ${party.size}`;
	}
	return `${party.leaderName} queues the party of ${party.size}. Leave the party to stay out.`;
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
		note: partyNote(requeue?.party ?? null),
		stub: (
			<span className="pmq-timer" role="timer">
				<small>Queuing in</small>
				<Clock text={String(left)} />
				<span className="sr-only">{`Queuing in ${left} seconds`}</span>
				{requeue ? <Fuse endsAt={requeue.dueAt} key={requeue.dueAt} /> : null}
			</span>
		),
		title: card ? `Queuing in ${left}` : (list ?? "Next match"),
		tone: "gold",
	};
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
				Leave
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
		note: me?.stayed ? "Stayed on the server with the crew" : null,
		stub: rematch ? (
			<span className="pmq-timer" role="timer">
				<b className="pmq-count">{rematchReadyLabel(rematch)}</b>
				<Clock text={clockOf(seconds)} />
				<span className="sr-only">{`${seconds} seconds to ready up`}</span>
				<Fuse endsAt={rematch.endsAt} key={rematch.endsAt} />
			</span>
		) : null,
		title: "Continue with this lobby",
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
		note: rematch?.outcome ?? settled,
		stub: (
			<span className="rn-stamp pmq-stamp">{formed ? "Formed" : "Closed"}</span>
		),
		title: "Continue with this lobby",
		tone: formed ? "green" : "ink",
	};
}

const FACES: Record<PostMatchView, (input: FaceInput) => Face> = {
	again: (input) => ({
		actions: input.handle.queueAgain.available ? (
			<AgainButton {...input} />
		) : null,
		body: null,
		kicker: "Next match",
		note: input.settled,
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
	off: ({ handle, kicker, settled }) => ({
		actions: null,
		body: null,
		kicker,
		note: settled ?? handle.queueAgain.reason,
		stub: null,
		title: handle.autoQueue ? "Auto-queue is on" : "Auto-queue",
		tone: "ink",
	}),
	queued: ({ handle, kicker }) => ({
		actions: <Searching />,
		body: handle.requeue?.party ? (
			<p className="pmq-line">{`Party of ${handle.requeue.party.size}`}</p>
		) : null,
		kicker,
		note: null,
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

function faceOf(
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
		variant,
	});
}

export function PostMatchQueue({
	enabled,
	runId = null,
	variant,
}: PostMatchQueueProps) {
	const handle = usePostMatch(enabled);
	const [closedRun, closeRun] = useClosedRun();
	const { view } = handle;
	const run = handle.state?.run ?? null;
	// The end screen: nothing until the API answered, and nothing on the
	// report of an older run than the player's latest. A missing Steam link
	// shows at once, with the way to link it.
	const endShows =
		variant === "end" &&
		(view === "unlinked" ||
			(handle.state !== null && (!runId || run?.runId === runId)));
	const ref = usePlateHeight(endShows);
	const folded = useFolded(endShows);
	const face = faceOf(view, handle, variant);
	const note = handle.error ?? face.note;
	// The countdown's last three seconds warm the clock up.
	const last =
		view === "countdown" && handle.countdown !== null && handle.countdown <= 3;
	const attrs = {
		"data-auto": handle.autoQueue ? "on" : "off",
		"data-last": last,
		"data-state": view,
		"data-testid": `post-match-${variant}`,
		"data-tone": face.tone,
		"data-variant": variant,
	};
	const noteLine = note ? (
		<p
			className="pmq-note"
			data-error={Boolean(handle.error)}
			role={handle.error ? "alert" : "status"}
		>
			{note}
		</p>
	) : null;

	if (variant === "card") {
		if (!cardShows(view, handle.state, closedRun)) {
			return null;
		}
		return (
			<li {...attrs} aria-label="Next match" className="nt-card pmq">
				<span aria-hidden="true" className="nt-icon pmq-dial">
					{face.stub ?? <PlaylistMark tone={face.tone} />}
				</span>
				<div className="nt-card__body">
					<span className="pmq-kicker">{face.kicker}</span>
					<b className="nt-card__title pmq-title">{face.title}</b>
					{face.body}
					{noteLine}
					{face.actions ? (
						<div className="nt-card__actions pmq-actions">{face.actions}</div>
					) : null}
				</div>
				{run && view !== "countdown" && view !== "rematch" ? (
					<button
						aria-label="Close"
						className="nt-card__close"
						data-sound="panel-close"
						onClick={() => closeRun(run.runId)}
						type="button"
					>
						<svg aria-hidden="true" viewBox="0 0 16 16">
							<path d="M4 4l8 8M12 4l-8 8" />
						</svg>
					</button>
				) : null}
			</li>
		);
	}

	if (!endShows) {
		return null;
	}
	return (
		<section
			{...attrs}
			aria-label="Next match"
			className="pmq"
			data-folded={folded}
			ref={ref}
		>
			<div className="rn-paper pmq-ticket">
				<div className="pmq-band">
					<span className="pmq-kicker">{face.kicker}</span>
					{view === "unlinked" ? null : <AutoToggle handle={handle} />}
				</div>
				<div className="pmq-main">
					<div className="pmq-text">
						<b className="pmq-title">{face.title}</b>
						{noteLine}
					</div>
					{face.stub ? <div className="pmq-stub">{face.stub}</div> : null}
				</div>
				{face.body ? <div className="pmq-body">{face.body}</div> : null}
				{face.actions ? (
					<div className="pmq-actions">{face.actions}</div>
				) : null}
			</div>
		</section>
	);
}
