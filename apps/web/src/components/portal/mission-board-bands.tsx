"use client";

// The mission board's bands (mission-board.tsx): a playlist's band with its
// coin, countdown, modifiers and postcards, and the cadence group (Daily,
// Weekly, Every 2 hours) the bands that turn over together sit under.

import type { ReactNode } from "react";

import {
	type BoardBand,
	type BoardCadenceGroup,
	groupQueueable,
} from "../board-view";
import {
	COUNTDOWN_PREFIX,
	formatCountdown,
	formatMultiplier,
	windowModifiers,
} from "../playlist-data";
import { siteTime } from "../site-clock";
import { type BoardPicks, Card } from "./mission-board-card";
import { ModeHelp } from "./mode-help";
import { ModifierTag } from "./modifier-tag";
import { Coin, Glyph } from "./shared";

export function Band({
	band,
	chosenId,
	now,
	onChoose,
	picks,
	signedIn,
}: {
	band: BoardBand;
	chosenId: string | null;
	now: number;
	onChoose: (entryId: string) => void;
	picks: BoardPicks | null;
	signedIn: boolean;
}) {
	const { playlist } = band;
	const modifiers = windowModifiers(band.modifiers);
	const clearable = band.rows.filter((row) => row.clearable);
	const done = clearable.filter((row) => row.cleared).length;
	// The leader can queue a whole playlist at once, as TF2 Casual's groups.
	const queueable = picks
		? band.rows
				.map((row) => row.entry.id)
				.filter((id) => picks.available.includes(id))
		: [];
	const allQueued =
		queueable.length > 0 && queueable.every((id) => picks?.ids.includes(id));
	return (
		<section
			aria-label={playlist.label}
			className="jb-band"
			data-accent={playlist.accent}
			data-testid={`board-band-${playlist.id}`}
		>
			<header className="jb-band__head">
				<Coin glyph={playlist.id} />
				<div className="jb-band__name">
					<h3>
						{playlist.label}
						{band.mercs > 0 ? (
							<i title={`${band.mercs} playing`}>{band.mercs}</i>
						) : null}
					</h3>
					<ModeHelp modifiers={band.modifiers} playlist={playlist} />
				</div>
				<p className="jb-band__clock" role="timer">
					{COUNTDOWN_PREFIX[playlist.id]}{" "}
					<b>{formatCountdown(Date.parse(band.endsAt) - siteTime(now))}</b>
				</p>
				<div className="jb-band__meta">
					{playlist.xpMultiplier > 1 ? (
						<span className="rn-tag rn-tag--gold">
							{formatMultiplier(playlist.xpMultiplier)} XP
						</span>
					) : null}
					{modifiers.map((modifier) => (
						<ModifierTag key={modifier.id} modifier={modifier} />
					))}
					{picks && !picks.locked && queueable.length > 1 ? (
						<button
							aria-pressed={allQueued}
							className="rn-btn rn-btn--sm jb-band__all"
							onClick={() => picks.onToggleMany(queueable, !allQueued)}
							type="button"
						>
							{allQueued ? "Unqueue all" : "Queue all"}{" "}
							<span className="jb-all__of">{playlist.label}</span>
						</button>
					) : null}
					{signedIn && clearable.length > 0 ? (
						<p
							className={`jb-band__tally ${done === clearable.length ? "is-all" : ""}`}
							data-testid="rotation-progress"
						>
							<span aria-hidden="true">
								{clearable.map((row) => (
									<i
										className={
											row.cleared
												? "is-done"
												: row.clearedBefore
													? "is-before"
													: ""
										}
										key={row.entry.id}
									>
										{row.cleared ? <Glyph name="check" /> : null}
									</i>
								))}
							</span>
							<b>
								{done} of {clearable.length}
								<span className="sr-only"> cleared this round</span>
							</b>
						</p>
					) : null}
				</div>
			</header>
			{picks?.shut.get(playlist.id) ? (
				<p className="jb-band__rule">{picks.shut.get(playlist.id)}</p>
			) : null}
			<ul className="jb-cards">
				{band.rows.map((row) => (
					<Card
						chosen={row.entry.id === chosenId}
						flat={false}
						key={row.entry.id}
						now={now}
						onChoose={onChoose}
						picks={picks}
						row={row}
					/>
				))}
			</ul>
		</section>
	);
}

/** Daily, Weekly or Every 2 hours: a tab over the playlists that turn over
 * together, with when they turn over and how many are cleared. */
export function CadenceGroup({
	children,
	group,
	now,
	picks,
	signedIn,
}: {
	children: ReactNode;
	group: BoardCadenceGroup;
	now: number;
	picks: BoardPicks | null;
	signedIn: boolean;
}) {
	const rows = group.bands.flatMap((band) => band.rows);
	const clearable = rows.filter((row) => row.clearable);
	const done = clearable.filter((row) => row.cleared).length;
	const id = `jb-group-${group.cadence}`;
	// The leader queues every Daily or Weekly mission at once (#70).
	const queueable = picks ? groupQueueable(group, picks.available) : [];
	const allQueued =
		queueable.length > 0 &&
		queueable.every((entryId) => picks?.ids.includes(entryId));
	return (
		<section
			aria-labelledby={id}
			className="jb-group"
			data-cadence={group.cadence}
			data-testid={`board-group-${group.cadence}`}
		>
			<header className="jb-group__head">
				<h3 className="jb-group__tab" id={id}>
					{group.label}
				</h3>
				<p className="jb-group__note">
					{group.note}
					<span>
						{rows.length} {rows.length === 1 ? "mission" : "missions"}
					</span>
				</p>
				<p className="jb-group__clock" role="timer">
					<span>{group.cadence === "slot" ? "Next map in" : "Resets in"}</span>{" "}
					<b>{formatCountdown(Date.parse(group.endsAt) - siteTime(now))}</b>
				</p>
				{signedIn && clearable.length > 0 ? (
					<p
						className={`jb-group__done ${done === clearable.length ? "is-all" : ""}`}
					>
						<b>
							{done} of {clearable.length}
						</b>{" "}
						cleared
					</p>
				) : null}
				{/* One playlist alone: its own Queue all says the same. */}
				{picks &&
				!picks.locked &&
				group.bands.length > 1 &&
				queueable.length > 1 ? (
					<button
						aria-pressed={allQueued}
						className="rn-btn rn-btn--sm jb-group__all"
						data-testid={`queue-all-${group.cadence}`}
						onClick={() => picks.onToggleMany(queueable, !allQueued)}
						type="button"
					>
						{allQueued ? "Unqueue all" : "Queue all"}{" "}
						<span className="jb-all__of">{group.label}</span>
					</button>
				) : null}
			</header>
			<div className="jb-bands">{children}</div>
		</section>
	);
}
