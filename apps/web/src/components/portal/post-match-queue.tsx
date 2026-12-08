"use client";

// After a run: the auto-queue toggle and its countdown (Cancel), Queue again
// with the setting off, and "Continue with this lobby" (ready x/y, who is
// ready, the timer, Ready and Leave). One component, two places: the end
// screen (variant "end", app/match/page.tsx) and a card in the portal's
// notification stack on every screen (variant "card", renown-portal.tsx).
// All data and actions come from usePostMatch (lib/post-match); this file
// only lays them out. The markup hooks are for the styles: root `.pmq` with
// data-state (post-match-view.ts) and data-auto, children pmq-toggle,
// pmq-timer, pmq-cancel, pmq-again, pmq-members, pmq-member, pmq-count,
// pmq-ready, pmq-leave and pmq-note.

import {
	isPlaylistId,
	type PostMatchRematch,
	type PostMatchRematchMember,
	playlistById,
	rematchReadyLabel,
} from "@renown/game-data";
import { useEffect, useState } from "react";

import { cardShows } from "@/lib/post-match/post-match-view";
import {
	type PostMatchHandle,
	usePostMatch,
} from "@/lib/post-match/use-post-match";
import { LinkSteamPanel } from "../link-steam-panel";

import "../../styles/post-match.css";

export interface PostMatchQueueProps {
	/** "end": the block on the end screen; "card": the plate in the stack. */
	variant: "end" | "card";
	/** Signed in and online. */
	enabled: boolean;
	/** End screen: the run on screen. The block shows for the latest run only. */
	runId?: string | null;
}

const CLOSED_KEY = "renown:post-match-card-closed";

/** The run whose card the player closed on this tab, or null. */
function useClosedRun(): [string | null, (runId: string) => void] {
	const [closed, setClosed] = useState<string | null>(null);
	useEffect(() => {
		setClosed(window.sessionStorage.getItem(CLOSED_KEY));
	}, []);
	return [
		closed,
		(runId) => {
			window.sessionStorage.setItem(CLOSED_KEY, runId);
			setClosed(runId);
		},
	];
}

function playlistLabel(id: string | null | undefined): string {
	return isPlaylistId(id) ? playlistById(id).label : "the same playlist";
}

function Toggle({ handle }: { handle: PostMatchHandle }) {
	return (
		<label className="pmq-toggle">
			<input
				checked={handle.autoQueue}
				disabled={handle.busy === "toggle"}
				onChange={(event) =>
					void handle.toggleAutoQueue(event.currentTarget.checked)
				}
				type="checkbox"
			/>
			<span>Auto-queue after a run</span>
		</label>
	);
}

function Countdown({ handle }: { handle: PostMatchHandle }) {
	const requeue = handle.requeue;
	if (!requeue) {
		return null;
	}
	const party = requeue.party;
	const who =
		party && !party.youLead
			? `${party.leaderName} queues the party`
			: party
				? `Queueing your party of ${party.size}`
				: "Queueing";
	return (
		<>
			<p className="pmq-timer" role="timer">
				{who} for {playlistLabel(requeue.playlistId)} in{" "}
				<b>{handle.countdown ?? 0}s</b>
			</p>
			{requeue.canCancel ? (
				<button
					className="pmq-cancel"
					data-sound="click"
					disabled={handle.busy === "cancel"}
					onClick={() => void handle.cancel()}
					type="button"
				>
					Cancel
				</button>
			) : (
				<p className="pmq-note">
					Only the party leader can stop it. Leave the party to stay out.
				</p>
			)}
		</>
	);
}

function memberLine(member: PostMatchRematchMember): string {
	if (member.left) {
		return "Left";
	}
	if (member.stayed) {
		return "On the server";
	}
	return member.ready ? "Ready" : "Waiting";
}

function Lobby({
	handle,
	rematch,
}: {
	handle: PostMatchHandle;
	rematch: PostMatchRematch;
}) {
	const open = rematch.state === "open";
	const me = rematch.members.find((member) => member.you);
	const done = !me || me.left || me.ready;
	return (
		<div className="pmq-lobby">
			<p className="pmq-head">
				<span>Continue with this lobby</span>
				<span className="pmq-count">{rematchReadyLabel(rematch)}</span>
				{open ? (
					<span className="pmq-timer" role="timer">
						{handle.rematchSecondsLeft ?? 0}s
					</span>
				) : null}
			</p>
			<ul className="pmq-members">
				{rematch.members.map((member) => (
					<li
						className="pmq-member"
						data-left={member.left ? "true" : "false"}
						data-ready={member.ready ? "true" : "false"}
						data-stayed={member.stayed ? "true" : "false"}
						data-you={member.you ? "true" : "false"}
						key={member.steamId}
					>
						{member.image ? (
							// biome-ignore lint/performance/noImgElement: a small Steam avatar
							<img alt="" height={24} src={member.image} width={24} />
						) : null}
						<span className="pmq-name">
							{member.displayName}
							{member.leader ? " (leader)" : ""}
						</span>
						<span className="pmq-mark">{memberLine(member)}</span>
					</li>
				))}
			</ul>
			{open && me && !me.left ? (
				<div className="pmq-actions">
					<button
						className="pmq-ready"
						data-sound="click"
						disabled={done || handle.busy === "ready"}
						onClick={() => void handle.ready()}
						type="button"
					>
						{me.ready ? "Ready" : "Ready up"}
					</button>
					<button
						className="pmq-leave"
						data-sound="click"
						disabled={handle.busy === "leave"}
						onClick={() => void handle.leave()}
						type="button"
					>
						Leave
					</button>
				</div>
			) : null}
			{rematch.outcome ? <p className="pmq-note">{rematch.outcome}</p> : null}
		</div>
	);
}

function Body({ handle }: { handle: PostMatchHandle }) {
	const { queueAgain, requeue, view } = handle;
	if (view === "unlinked") {
		return <LinkSteamPanel feature="queue" />;
	}
	const settled =
		requeue && requeue.state !== "pending" && requeue.message ? (
			<p className="pmq-note">{requeue.message}</p>
		) : null;
	return (
		<>
			{handle.rematch ? (
				<Lobby handle={handle} rematch={handle.rematch} />
			) : null}
			{view === "countdown" || requeue?.state === "pending" ? (
				<Countdown handle={handle} />
			) : (
				settled
			)}
			{handle.state?.queued ? (
				<p className="pmq-note">You are in the queue</p>
			) : null}
			{queueAgain.available ? (
				<button
					className="pmq-again"
					data-sound="click"
					disabled={handle.busy === "queueAgain"}
					onClick={() => void handle.queueAgainNow()}
					type="button"
				>
					Queue again for {playlistLabel(queueAgain.playlistId)}
				</button>
			) : queueAgain.reason &&
				!handle.state?.queued &&
				view !== "countdown" &&
				view !== "rematch" ? (
				<p className="pmq-note">{queueAgain.reason}</p>
			) : null}
			{handle.error ? (
				<p className="pmq-note" data-tone="error" role="alert">
					{handle.error}
				</p>
			) : null}
			<Toggle handle={handle} />
		</>
	);
}

export function PostMatchQueue({
	enabled,
	runId = null,
	variant,
}: PostMatchQueueProps) {
	const handle = usePostMatch(enabled);
	const [closedRun, closeRun] = useClosedRun();
	const run = handle.state?.run ?? null;
	const attrs = {
		"aria-label": "After the run",
		className: `pmq pmq--${variant}`,
		"data-auto": handle.autoQueue ? "on" : "off",
		"data-state": handle.view,
		"data-testid": `post-match-${variant}`,
	};
	if (variant === "card") {
		if (!cardShows(handle.view, handle.state, closedRun)) {
			return null;
		}
		return (
			<li {...attrs}>
				<p className="pmq-title">After the run</p>
				<Body handle={handle} />
				{run && handle.view !== "countdown" && handle.view !== "rematch" ? (
					<button
						aria-label="Close"
						className="pmq-close"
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
	// The end screen: nothing until the API answered, and nothing on the
	// report of an older run than the player's latest.
	if (!handle.state || (runId && run?.runId !== runId)) {
		return null;
	}
	return (
		<section {...attrs}>
			<p className="pmq-title">Next match</p>
			<Body handle={handle} />
		</section>
	);
}
