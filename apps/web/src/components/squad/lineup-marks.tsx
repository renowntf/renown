// The ready marks of the squad lineup: a big green check at the top right
// of every merc who is ready (owner, 1 Dec 2026: the small READY tag on the
// plate was not obvious). They are a layer of their own over the models,
// laid out row by row exactly as the figures are (squad.css), so a mark
// stands by its merc's head at every size and in every rank.

import type { CSSProperties } from "react";

import { type Column, columnKey } from "./lineup-columns";
import { rankScale } from "./lineup-rows";
import { columnDepth } from "./lineup-stage-sizes";

import "../../styles/squad-ready.css";
import "../../styles/squad-invite.css";

/** True for a merc who is set to go: ready in the party, or holding a slot
 * in a match that was found. */
export function isReady(column: Column): boolean {
	const tone = column.kind === "merc" ? column.merc.status?.tone : null;
	return tone === "ready" || tone === "held";
}

interface RankRow {
	rank: number;
	slice: readonly { column: Column; index: number }[];
}

export function ReadyMarks({
	forwardKey,
	places,
	rows,
}: {
	/** The merc who stands forward and larger (you, on the lobby). */
	forwardKey: string | null;
	places: readonly ({ nudge: number; spot: number } | undefined)[];
	/** The ranks as the lineup draws them. */
	rows: readonly RankRow[];
}) {
	if (!rows.some((row) => row.slice.some((entry) => isReady(entry.column)))) {
		return null;
	}
	return (
		<>
			{rows.map(({ rank, slice }) => (
				<div
					aria-hidden="true"
					className="sq__row sq__row--marks"
					key={rank}
					style={
						{
							"--sq-k": slice.length,
							"--sq-r": rank,
							"--sq-s": rankScale(rank),
						} as CSSProperties
					}
				>
					<ol className="sq__figures">
						{slice.map(({ column, index }) => {
							const forward =
								column.kind === "merc" && column.merc.key === forwardKey;
							return (
								<li
									className={`sq-fig ${forward ? "is-forward" : ""}`}
									key={columnKey(column)}
									style={
										{
											"--sq-nx": places[index]?.nudge ?? 0,
											"--sq-z": columnDepth(places[index]?.spot ?? 0, forward),
										} as CSSProperties
									}
								>
									{isReady(column) ? (
										<span className="sq-ready">
											<svg viewBox="0 0 24 24">
												<title>Ready</title>
												<path d="M5 12.6l4.6 4.6L19.2 7.4" />
											</svg>
										</span>
									) : null}
								</li>
							);
						})}
					</ol>
				</div>
			))}
		</>
	);
}

/**
 * The empty places of your party you can invite into: a plus floating over
 * the place's plate on the floor, and nothing else (owner, 4 Dec 2026: no
 * outline of a merc, only a plus and a plate). The plus and the plate are
 * one button; the plate under it is the lineup's own (squad.css
 * .sq-spot.is-open), this one only takes the pointer and lights up. A layer
 * of its own over the models, laid out as the ready marks are.
 */
export function InviteTaps({
	places,
	rows,
}: {
	places: readonly ({ nudge: number; spot: number } | undefined)[];
	rows: readonly RankRow[];
}) {
	const invites = (column: Column) =>
		column.kind === "open" ? column.slot.onInvite : undefined;
	if (!rows.some((row) => row.slice.some((entry) => invites(entry.column)))) {
		return null;
	}
	return (
		<>
			{rows.map(({ rank, slice }) => (
				<div
					className="sq__row sq__row--taps"
					data-rank={rank}
					key={rank}
					style={
						{
							"--sq-k": slice.length,
							"--sq-r": rank,
							"--sq-s": rankScale(rank),
						} as CSSProperties
					}
				>
					<ol className="sq__figures">
						{slice.map(({ column, index }) => {
							const onInvite = invites(column);
							return (
								<li
									aria-hidden={onInvite ? undefined : true}
									className="sq-fig"
									key={columnKey(column)}
									style={
										{
											"--sq-nx": places[index]?.nudge ?? 0,
											"--sq-z": columnDepth(places[index]?.spot ?? 0, false),
										} as CSSProperties
									}
								>
									{onInvite ? (
										<button
											aria-label="Invite a friend to this place"
											className="sq-invite"
											onClick={onInvite}
											type="button"
										>
											<span aria-hidden="true" className="sq-invite__plate" />
											<span aria-hidden="true" className="sq-invite__plus">
												<svg viewBox="0 0 24 24">
													<title>Invite</title>
													<path d="M12 5v14M5 12h14" />
												</svg>
											</span>
										</button>
									) : null}
								</li>
							);
						})}
					</ol>
				</div>
			))}
		</>
	);
}
