"use client";

// TF2's contracts drawer (Gun Mettle and Tough Break, 2015), under the
// ConTracker: Miss Pauling's purple suitcase in a dark game dialog. Its
// title bar on top, the padded lining with the contracts strapped and
// clipped inside, and along the bottom the game's labelled bars, each a
// black slot with an orange fill and the count in the middle. The daily
// clock and the rerolls sit in that row too, so nothing floats over the
// cards. contract-boards.tsx fills it; drawer.css draws it.

import type { ReactNode } from "react";

import { zoneWords } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import type { ContractRotation } from "../contract-rotation";
import { timeLeft } from "../contract-rotation";
import { PointsBar } from "./contracker-sheet";
import { REROLL_SOURCES, rerollNote } from "./contract-rotation-rules";
import { Glyph, progressPercent } from "./shared";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

const DAILY_TIME: Intl.DateTimeFormatOptions = {
	hour: "numeric",
	minute: "2-digit",
};
const WEEKLY_TIME: Intl.DateTimeFormatOptions = {
	...DAILY_TIME,
	weekday: "long",
};

/** The dialog: title bar, the suitcase, and the bar row under it. */
export function DrawerFrame({
	children,
	foot,
	tools,
}: {
	children: ReactNode;
	foot?: ReactNode;
	/** At the right end of the title bar. */
	tools?: ReactNode;
}) {
	return (
		<div className="ct-drawer">
			<header className="ct-drawer__bar">
				<h2>Contracts drawer</h2>
				{tools}
			</header>
			<div className="ct-case">
				<div className="ct-case__lining">{children}</div>
			</div>
			{foot}
		</div>
	);
}

/** The woven label sewn on a pocket: what the pocket holds. */
export function ClothTag({
	children,
	note,
}: {
	children: string;
	note?: string;
}) {
	return (
		<h3 className="ct-tag">
			{children}
			{note ? <small>{note}</small> : null}
		</h3>
	);
}

/** A reset clock as one of the drawer's bars: the slot fills as the day
 * (or week) runs out, and the time left sits in the middle. */
function ClockBar({
	at,
	label,
	now,
	weekly = false,
}: {
	at: string;
	label: string;
	now: number;
	weekly?: boolean;
}) {
	const zone = useTimeZone();
	const end = Date.parse(at);
	const left = Math.max(0, end - now);
	const period = weekly ? WEEK_MS : DAY_MS;
	const gone = Math.min(period, Math.max(0, period - left));
	const local = zoneWords(end, weekly ? WEEKLY_TIME : DAILY_TIME, zone);
	return (
		<p className="ct-ledger__row">
			<small>{label}</small>
			<time
				className="ct-points ct-points--clock"
				dateTime={at}
				title={weekly ? `Every ${local}` : `Every day at ${local}`}
			>
				<i style={{ width: `${progressPercent(gone, period)}%` }} />
				<b>{timeLeft(left)}</b>
			</time>
		</p>
	);
}

/** The bottom of the drawer, as in the game: a stamp, then the bars. */
export function DrawerLedger({
	authenticated,
	now,
	rotation,
}: {
	authenticated: boolean;
	now: number;
	rotation: ContractRotation;
}) {
	const { daily, weekly } = rotation;
	const dailyDone = daily.contracts.filter((contract) => contract.done).length;
	const weeklyDone = weekly.contracts.filter(
		(contract) => contract.done
	).length;
	return (
		<footer className="ct-ledger">
			<span aria-hidden="true" className="ct-ledger__stamp">
				<Glyph name="star" />
			</span>
			{authenticated && daily.contracts.length > 0 ? (
				<p className="ct-ledger__row">
					<small>Orders completed today</small>
					<PointsBar goal={daily.contracts.length} value={dailyDone} />
				</p>
			) : null}
			{authenticated && weekly.contracts.length > 0 ? (
				<p className="ct-ledger__row">
					<small>Operations this week</small>
					<PointsBar goal={weekly.contracts.length} value={weeklyDone} />
				</p>
			) : null}
			<ClockBar at={daily.resetsAt} label="New orders in" now={now} />
			{weekly.contracts.length > 0 ? (
				<ClockBar
					at={weekly.resetsAt}
					label="New operations in"
					now={now}
					weekly
				/>
			) : null}
			{authenticated ? (
				<p className="ct-ledger__row ct-ledger__row--text">
					<small>Rerolls</small>
					<b title={REROLL_SOURCES}>{rerollNote(daily)}</b>
				</p>
			) : (
				<p className="ct-ledger__row ct-ledger__row--text">
					<small>Progress</small>
					<b>Sign in to see progress and reroll</b>
				</p>
			)}
		</footer>
	);
}
