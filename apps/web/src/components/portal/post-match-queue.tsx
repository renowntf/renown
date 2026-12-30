"use client";

// After a run: the next match. One component, two places. On the end screen
// (/match, variant "end", app/match/page.tsx) a ticket plate stands at the
// bottom right over the map, beside the squad, as the lobby's order sheet
// does; on a phone it is the bar under the squad with one green button, as
// the lobby's order dock. On every other screen it is a card in the
// notification stack (variant "card", renown-portal.tsx), the match-found
// card's plate. It shows the auto-queue countdown, the queue, Queue again
// and the ready check "Play again together?". On a short or narrow window
// (TF2's own browser, a small laptop) the plate lies down as a bar along the
// foot of the screen (post-match-bar.css). All data and actions come from
// usePostMatch (lib/post-match); what each state says is in
// post-match-faces.tsx; this file only lays it out and never fetches. Rules:
// lobby-and-queue.mdx "After a run".
//
// Markup hooks for the styles (post-match.css): root `.pmq` with data-state
// (post-match-view.ts), data-auto, data-tone and data-variant; children
// pmq-toggle, pmq-timer, pmq-clock, pmq-cancel, pmq-again, pmq-members,
// pmq-member[data-ready][data-left][data-stayed], pmq-count, pmq-ready,
// pmq-leave and pmq-note.

import { useContext, useEffect } from "react";

import { cardShows } from "@/lib/post-match/post-match-view";
import { usePostMatch } from "@/lib/post-match/use-post-match";
import { LeadSlotContext } from "../notifications/lead-slot";
import type { LeadState } from "../notifications/notification-view";
import { faceOf } from "./post-match-faces";
import {
	AutoToggle,
	PlaylistMark,
	useClosedRun,
	useFolded,
	usePlateHeight,
} from "./post-match-parts";

import "../../styles/post-match.css";
import "../../styles/post-match-lobby.css";
import "../../styles/post-match-bar.css";
import "../../styles/post-match-card.css";

export interface PostMatchQueueProps {
	/** Signed in and online. */
	enabled: boolean;
	/** End screen: the run on screen. The plate shows for the latest run only. */
	runId?: string | null;
	/** "end": the plate on the end screen; "card": the plate in the stack. */
	variant: "end" | "card";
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
	// The card shares one place with the notices (lead-slot.ts).
	const clockRuns = view === "countdown" || view === "rematch";
	let cardState: LeadState = null;
	if (variant === "card" && cardShows(view, handle.state, closedRun)) {
		cardState = clockRuns ? "clock" : "offer";
	}
	const slot = useContext(LeadSlotContext);
	const tell = slot?.tell;
	useEffect(() => {
		tell?.(cardState);
		return () => tell?.(null);
	}, [tell, cardState]);
	const ref = usePlateHeight(endShows);
	const folded = useFolded(endShows);
	const face = faceOf(view, handle, variant);
	const note = handle.error ?? face.note;
	// The countdown's last three seconds warm the clock up.
	const last =
		view === "countdown" && handle.countdown !== null && handle.countdown <= 3;
	const attrs = {
		"data-auto": handle.autoQueue ? "on" : "off",
		"data-clock": clockRuns ? "on" : "off",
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
		if (!cardState || slot?.waits) {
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
				{run && !clockRuns ? (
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
