"use client";

// The mission board as the party's mission picker (owner, 1 Dec 2026: the
// board's map and stamps are the picker, not a separate sheet). The leader
// ticks stamps for the queue; the other members suggest. This file makes the
// board's picks and the bar over the stamps: what the queue will draw, the
// "only uncompleted" switch, the party's suggestions and Clear picks.

import type { PlaylistState } from "@renown/game-data";
import {
	missionSuggestions,
	QUEUE_MAX_ENTRIES,
	queueCapText,
	resolveSelection,
	unfitPicks,
} from "@renown/game-data";
import { toast } from "sonner";

import {
	isPartyLeader,
	partyMembers,
	pickableIds,
	pickGroups,
	picksLeftOut,
	queueMark,
	queueSummary,
	togglePicks,
} from "../party-view";
import type { PartyState } from "../use-party";
import type { BoardPicks } from "./mission-board";
import { SuggestionBoard, WantButton, wantersOf } from "./party-wants";

import "../../styles/party.css";
import "../../styles/party-wants.css";
import "../../styles/board-picks.css";

/** The board's picks for this party, or null without a party answer. */
export function boardPicks(
	party: PartyState,
	playlists: readonly PlaylistState[]
): BoardPicks | null {
	const { status } = party;
	if (!status) {
		return null;
	}
	const members = partyMembers(status);
	const groups = pickGroups(playlists, members.length);
	const available = pickableIds(groups);
	const ids = party.selection.entryIds.filter((id) => available.includes(id));
	const outgrown = unfitPicks(playlists, party.selection, members.length).map(
		(pick) => pick.entryId
	);
	// The same answer the bar's "Queues N missions" reads, so every stamp the
	// queue draws says so.
	const resolved = resolveSelection(
		party.selection,
		available,
		members.map((member) => member.cleared)
	);
	const leader = isPartyLeader(status);
	const me = members.find((member) => member.you);
	const suggestions = missionSuggestions(members);
	const toggle = (entryIds: readonly string[], on: boolean) => {
		const next = togglePicks(party.selection.entryIds, available, entryIds, on);
		const left = on ? picksLeftOut(next, available, entryIds) : 0;
		if (left > 0) {
			// The cap keeps a queue the API takes; it is never silent.
			toast(queueCapText(left));
		}
		party.setSelection({ ...party.selection, entryIds: next });
	};
	return {
		atLimit: ids.length >= QUEUE_MAX_ENTRIES,
		available,
		ids,
		locked: !leader || status.queue !== null,
		mark: (entryId) => queueMark(entryId, party.selection, resolved, ids),
		onToggle: (entryId, on) => toggle([entryId], on),
		onToggleMany: (entryIds, on) => toggle(entryIds, on),
		outgrown,
		shut: new Map(
			groups.flatMap((group) =>
				group.fit.reason ? [[group.playlist.id, group.fit.reason]] : []
			)
		),
		want:
			members.length > 1 && !leader && me
				? (entryId) => <WantButton entryId={entryId} me={me} party={party} />
				: null,
		wanters: (entryId) => wantersOf(suggestions, entryId),
	};
}

/** Over the stamps: what the queue draws, and the party's suggestions. */
export function PickBar({
	party,
	picks,
	playlists,
}: {
	party: PartyState;
	picks: BoardPicks;
	playlists: readonly PlaylistState[];
}) {
	const { status } = party;
	if (!status) {
		return null;
	}
	const members = partyMembers(status);
	const groups = pickGroups(playlists, members.length);
	const { selection } = party;
	const resolved = resolveSelection(
		selection,
		picks.available,
		members.map((member) => member.cleared)
	);
	const summary = queueSummary(selection, resolved);
	// Nothing ticked but the switch picks for you: point at the outlined
	// stamps, so the count has something to match on the board.
	const drawn =
		picks.ids.length === 0 &&
		!resolved.allCleared &&
		resolved.entryIds.length > 0
			? "Outlined stamps are the ones it draws."
			: "";
	const detail = [summary.detail, drawn].filter(Boolean).join(". ");
	// "Queues 2": a narrow phone leaves the last word out of the small bar.
	const cut = summary.title.lastIndexOf(" ");
	const counted = resolved.entryIds.length > 0;
	const leader = isPartyLeader(status);
	const queued = status.queue !== null;
	const inParty = members.length > 1;

	return (
		<section aria-label="Your picks" className="rn-paper bp">
			<div className="bp__bar">
				<p aria-live="polite" className="bp__sum">
					<b>
						{summary.title.slice(0, cut)}{" "}
						<span className={counted ? "bp__word" : undefined}>
							{summary.title.slice(cut + 1)}
						</span>
					</b>
					{/* Left out of the small bar, where the switch and the outlined
					 * stamps say it; "All cleared" always stays. */}
					<small className={resolved.allCleared ? undefined : "bp__hint"}>
						{detail ||
							(leader
								? "Tick the stamps the party queues for. None ticked is any mission."
								: "The party leader ticks the stamps the party queues for.")}
					</small>
				</p>
				<label className="pt-switch">
					<input
						aria-checked={selection.pick === "uncompleted"}
						checked={selection.pick === "uncompleted"}
						disabled={picks.locked}
						onChange={(event) =>
							party.setSelection({
								...selection,
								pick: event.target.checked ? "uncompleted" : "chosen",
							})
						}
						role="switch"
						type="checkbox"
						// The native switch (Safari today). React's types do not know the
						// attribute yet; role="switch" and the drawn lever cover the rest.
						{...({ switch: "" } as object)}
					/>
					<span aria-hidden="true" className="pt-switch__track" />
					<span>Only uncompleted</span>
				</label>
				{leader ? (
					<button
						className="rn-btn rn-btn--sm"
						disabled={picks.locked || picks.ids.length === 0}
						onClick={() => party.setSelection({ ...selection, entryIds: [] })}
						type="button"
					>
						Clear <span className="bp__more">picks</span>
					</button>
				) : null}
			</div>
			{queued ? (
				<p className="bp__note">
					The party is in the queue. Leave it to change the missions.
				</p>
			) : null}
			{picks.atLimit && !picks.locked ? (
				<p className="bp__note">
					That is the most one queue can name ({QUEUE_MAX_ENTRIES}).
				</p>
			) : null}
			{inParty ? (
				<SuggestionBoard
					groups={groups}
					leader={leader}
					locked={picks.locked}
					me={members.find((member) => member.you)}
					onPick={(entryId) => picks.onToggle(entryId, true)}
					picked={picks.ids}
					suggestions={missionSuggestions(members)}
				/>
			) : null}
		</section>
	);
}
