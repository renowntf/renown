"use client";

// The surge event on the lobby's order sheet (styles/lobby-surge.css): a
// ticket clipped over the green button. While a Double XP Rush or an
// Overcharge Storm runs on every server the ticket is lit, gold or blue,
// with its time left and a fuse that burns down; before, it is a dark
// stand-by ticket that names the next one and counts down to it, with the
// signed-in merc's "Remind me" switch (surge-remind.tsx). A Storm
// counts in Expeditions only, so while it runs its ticket on another
// playlist's sheet carries the way there. On a phone the closed bar wears the same event as
// a small flag (SurgeFlag). The words are surge-lines.ts, the plan
// use-surges.ts.

import type { CSSProperties } from "react";

import { clockCells } from "./order-dock-rules";
import { RUSH_MARK, type SurgeSlip, surgeSlip } from "./surge-lines";
import { RemindSwitch, type SurgeRemind } from "./surge-remind";
import { type HeldSurges, useSecond } from "./use-surges";

function useSlip(surges: HeldSurges | null): SurgeSlip | null {
	const now = useSecond();
	return surges ? surgeSlip(surges.answer, now + surges.skew) : null;
}

/** The Renown faces have no tabular figures: each digit stands in a cell,
 *  so the clock does not jitter as it ticks (as the queue's, order-dock.tsx). */
function Clock({ clock }: { clock: string }) {
	return (
		<>
			{clockCells(clock).map((cell) => (
				<span className={cell.digit ? "sg-digit" : undefined} key={cell.place}>
					{cell.char}
				</span>
			))}
		</>
	);
}

/** A storm cloud and its bolt: the Storm's mark (Blitz has the bare bolt). */
function StormGlyph() {
	return (
		<svg aria-hidden="true" className="sg-storm" viewBox="0 0 32 32">
			<path
				className="sg-storm__cloud"
				d="M8.2 19.5a6.2 6.2 0 0 1-.5-12.4 8.3 8.3 0 0 1 15.9 1.2 5.7 5.7 0 0 1 .6 11.2z"
			/>
			<path
				className="sg-storm__bolt"
				d="M17.6 11.5 10.9 21h4.3l-2 9.5 8.4-12h-4.5l2.3-7z"
			/>
		</svg>
	);
}

function Mark({ kind }: { kind: SurgeSlip["kind"] }) {
	return kind === "overcharge" ? (
		<StormGlyph />
	) : (
		<>
			<b>{RUSH_MARK}</b>
			<small>XP</small>
		</>
	);
}

export function SurgeTicket({
	onOpenExpeditions = null,
	remind = null,
	surges,
}: {
	/** Opens the Expeditions sheet; null on that sheet itself, in a queue
	 *  or a match, and when Expeditions are not on. */
	onOpenExpeditions?: (() => void) | null;
	/** Null for a guest. */
	remind?: SurgeRemind | null;
	surges: HeldSurges | null;
}) {
	const slip = useSlip(surges);
	if (!slip) {
		return null;
	}
	const on = slip.state === "on";
	const toExpeditions =
		on && slip.kind === "overcharge" ? onOpenExpeditions : null;
	const fuse = { "--sg-left": slip.left } as CSSProperties;
	return (
		<section
			aria-label="Surge event"
			className="sg"
			data-kind={slip.kind}
			data-long={slip.soon ? undefined : true}
			data-state={slip.state}
			data-testid="surge-ticket"
		>
			<p className="sr-only">{slip.spoken}</p>
			<div className="sg__ticket">
				<span aria-hidden="true" className="sg__stub">
					<Mark kind={slip.kind} />
				</span>
				<span aria-hidden="true" className="sg__body">
					<span className="sg__top">
						<span className="sg__lamp" />
						<span className="sg__state">{on ? "On now" : "Next up"}</span>
						{on ? null : <span className="sg__where">{slip.where}</span>}
						<span className="sg__clock">
							{on ? null : <small>in</small>}
							<b>
								<Clock clock={slip.clock} />
							</b>
							{on ? <small>left</small> : null}
						</span>
					</span>
					<b className="sg__title">{slip.title}</b>
					{on ? (
						<span className="sg__gives">
							{slip.gives}
							{toExpeditions ? null : (
								<span className="sg__where">{slip.where}</span>
							)}
						</span>
					) : null}
				</span>
				{toExpeditions ? (
					<button className="sg__go" onClick={toExpeditions} type="button">
						Only in Expeditions
						<svg aria-hidden="true" height="10" viewBox="0 0 12 10" width="12">
							<path
								d="M1 5h9M6.5 1.2 10.5 5l-4 3.8"
								fill="none"
								stroke="currentColor"
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth="2.4"
							/>
						</svg>
					</button>
				) : null}
				{remind && !on ? <RemindSwitch remind={remind} /> : null}
				{on ? (
					<span aria-hidden="true" className="sg__fuse" style={fuse} />
				) : null}
			</div>
		</section>
	);
}

/** The same event on a phone's closed bar: a flag on the mission's ticket.
 *  Only an event that is on, or starts within the hour. */
export function SurgeFlag({ surges }: { surges: HeldSurges | null }) {
	const slip = useSlip(surges);
	if (!slip?.soon) {
		return null;
	}
	return (
		<span
			className="sg-flag"
			data-kind={slip.kind}
			data-state={slip.state}
			data-testid="surge-flag"
		>
			<span aria-hidden="true">
				{slip.kind === "overcharge" ? <StormGlyph /> : null}
				{slip.flag}
				<i>{slip.state === "on" ? "on" : "in"}</i>
				<b>
					<Clock clock={slip.clock} />
				</b>
			</span>
			<span className="sr-only">{`${slip.spoken} `}</span>
		</span>
	);
}
