"use client";

// One postcard of the mission board (mission-board.tsx): the map photo, the
// mission, its difficulty and clear XP, and the party's Queue tick when there
// is a queue. Also the leader's picks that every card reads.

import type { PartyMember } from "@renown/game-data";
import Image from "next/image";
import type { ReactNode } from "react";

import type { BoardRow } from "../board-view";
import { type QueueMark, stampClick } from "../mission-pick";
import {
	DIFFICULTY_LABELS,
	formatCountdown,
	mapHeroImage,
	stampLine,
} from "../playlist-data";
import { siteTime } from "../site-clock";
import { AotTags } from "./aot-tags";
import {
	ClearedBefore,
	ClearedStamp,
	ClearXp,
	clearWords,
} from "./clear-marks";
import { WantTag } from "./party-wants";
import { Breakable, Glyph } from "./shared";

const FIVE = [1, 2, 3, 4, 5];

/** How each queue mark draws on its stamp's tick (mission-pick.ts). */
const MARK_LOOK: Record<
	NonNullable<QueueMark>,
	{ className: string; label: string; title?: string }
> = {
	auto: {
		className: "is-auto",
		label: "Queued",
		title:
			"Nothing is ticked, so the queue draws this one. Tick stamps to choose your own.",
	},
	skipped: {
		className: "is-skip",
		label: "Skipped",
		title:
			"Everyone in the party has cleared this, so Only uncompleted leaves it out.",
	},
	ticked: { className: "is-on", label: "Queued" },
};

/** What the party leader has ticked for the queue, when there is a queue. */
export interface BoardPicks {
	/** True once the queue names as many missions as it can. */
	atLimit: boolean;
	/** The missions a party of this size may queue for. */
	available: readonly string[];
	ids: readonly string[];
	/** True for a member who is not the leader, and while in the queue. */
	locked: boolean;
	/** How the queue treats a mission, for its stamp (mission-pick.ts). */
	mark: (entryId: string) => QueueMark;
	onToggle: (entryId: string, on: boolean) => void;
	/** Picks the party outgrew: the API refuses the queue until untoggled. */
	outgrown: readonly string[];
	/** Ticks or clears several at once: a whole playlist. */
	onToggleMany: (entryIds: readonly string[], on: boolean) => void;
	/** Why a playlist cannot be queued by a party this size, by playlist id. */
	shut: ReadonlyMap<string, string>;
	/** A member's Suggest toggle for a mission; null for the leader. */
	want: ((entryId: string) => ReactNode) | null;
	/** The members who suggest a mission (game-data party-lead.ts). */
	wanters: (entryId: string) => readonly PartyMember[];
}

/** Difficulty as lit diamonds: one for Normal, five for Nightmare. */
function Pips({ level }: { level: number }) {
	return (
		<span aria-hidden="true" className="ct-pips" data-level={level}>
			{FIVE.map((pip) => (
				<i className={pip <= level ? "is-on" : ""} key={pip} />
			))}
		</span>
	);
}

export function Card({
	chosen,
	clock = false,
	flat,
	now,
	onChoose,
	picks,
	row,
}: {
	chosen: boolean;
	/** True when the list runs by end time: the card shows its countdown. */
	clock?: boolean;
	/** True in a sorted list, where the card names its own playlist. */
	flat: boolean;
	now: number;
	onChoose: (entryId: string) => void;
	picks: BoardPicks | null;
	row: BoardRow;
}) {
	const { entry, playlist } = row;
	const pickable = picks?.available.includes(entry.id) === true;
	const picked = picks?.ids.includes(entry.id) === true;
	const mark = pickable && picks ? picks.mark(entry.id) : null;
	const look = mark ? MARK_LOOK[mark] : null;
	// Too small for the party: no Queue tick, but the reason, and an untick
	// for one picked before the party grew.
	const shut = picks && !pickable ? picks.shut.get(playlist.id) : undefined;
	const outgrown = picks?.outgrown.includes(entry.id) === true;
	// A stamp with a usable Queue tick flips it and stays on the board; the
	// stamp and its box always agree. Without one the click shows the mission.
	const click = stampClick(entry.id, picks);
	const on = click.kind === "tick" ? picked : chosen;
	return (
		<li className="jb-item">
			<button
				aria-pressed={on}
				className={`rn-paper pl-card jb-card ${on ? "is-on" : ""} ${row.cleared ? "is-cleared" : ""}`}
				data-cleared={row.clearable ? row.cleared : undefined}
				data-testid={`board-card-${entry.id}`}
				onClick={() =>
					click.kind === "tick"
						? picks?.onToggle(entry.id, click.on)
						: onChoose(entry.id)
				}
				type="button"
			>
				<span className="pl-card__photo">
					<Image
						alt=""
						fill
						sizes="(max-width: 760px) 120px, 220px"
						src={mapHeroImage(entry.mapId)}
					/>
					{row.live > 0 ? (
						<span className="rn-tag rn-tag--red">{row.live} on</span>
					) : null}
					{row.cleared ? (
						<ClearedStamp />
					) : row.clearedBefore ? (
						<ClearedBefore />
					) : null}
				</span>
				<span className="jb-card__text">
					{flat ? (
						<span className="jb-card__mode" data-accent={playlist.accent}>
							<Glyph name={playlist.id} />
							{playlist.label}
						</span>
					) : null}
					<b>
						<Breakable text={entry.title} />
					</b>
					<small>{stampLine(entry)}</small>
					<AotTags className="jb-card__aot" side={entry.aotSide} size="sm" />
					<span className="jb-card__foot">
						{row.level > 0 ? (
							<>
								<Pips level={row.level} />
								{DIFFICULTY_LABELS[entry.difficulty ?? ""] ?? entry.difficulty}
							</>
						) : null}
						{clock ? (
							<time>
								{formatCountdown(Date.parse(row.endsAt) - siteTime(now))}
							</time>
						) : null}
						{picks ? <WantTag by={picks.wanters(entry.id)} /> : null}
						{row.cleared ? null : <ClearXp xp={row.clearXp} />}
					</span>
				</span>
				{row.clearable ? (
					<span className="sr-only">
						{clearWords(row.cleared, row.clearedBefore, row.clearXp)}
					</span>
				) : null}
			</button>
			{picks?.want && pickable ? picks.want(entry.id) : null}
			{picks && pickable && (look || !picks.want) ? (
				<label
					className={`jb-pick ${look?.className ?? ""}`}
					title={look?.title}
				>
					<input
						checked={picked}
						disabled={picks.locked || (picks.atLimit && !picked)}
						onChange={(event) => picks.onToggle(entry.id, event.target.checked)}
						type="checkbox"
					/>
					<i aria-hidden="true">{look ? <Glyph name="check" /> : null}</i>
					<span>
						{look?.label ?? "Queue"}
						<span className="sr-only">
							{" "}
							for {entry.title}
							{look?.title ? `. ${look.title}` : ""}
						</span>
					</span>
				</label>
			) : null}
			{picks && shut && !picks.want ? (
				<label className={`jb-pick is-shut ${outgrown ? "is-on" : ""}`}>
					<input
						checked={outgrown}
						disabled={picks.locked || !outgrown}
						onChange={() => picks.onToggle(entry.id, false)}
						type="checkbox"
					/>
					<i aria-hidden="true">{outgrown ? <Glyph name="check" /> : null}</i>
					<span>
						{shut}
						<span className="sr-only"> for {entry.title}</span>
					</span>
				</label>
			) : null}
		</li>
	);
}
