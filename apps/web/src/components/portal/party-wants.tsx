"use client";

// Mission suggestions on the mission board (game-data party-lead.ts).
// Members tap Suggest on the stamps they want; everyone sees the count on the
// stamp, and the leader gets the list over the board, most wanted first,
// with a button to pick each. Nobody votes: the leader still decides.

import {
	canWantMore,
	type MissionSuggestion,
	PARTY_MAX_WANTS,
	type PartyMember,
	wantCount,
} from "@renown/game-data";

import { findPickEntry, type PickGroup } from "../party-view";
import type { PartyState } from "../use-party";
import { AotTags } from "./aot-tags";
import { Face } from "./party-parts";
import { Glyph } from "./shared";

import "../../styles/party-wants.css";

/** The members who want this entry, leader left out. */
export function wantersOf(
	suggestions: readonly MissionSuggestion[],
	entryId: string
): readonly PartyMember[] {
	return suggestions.find((entry) => entry.entryId === entryId)?.by ?? [];
}

/** "3 want", stamped on a tile's photo; the names are in its title. */
export function WantTag({ by }: { by: readonly PartyMember[] }) {
	if (by.length === 0) {
		return null;
	}
	const names = by.map((member) => member.displayName).join(", ");
	return (
		<span className="pw-tag" title={`Suggested by ${names}`}>
			<b>{wantCount(by.length)}</b>
			<span className="sr-only">: {names}</span>
		</span>
	);
}

/** A member's Suggest toggle, a tag on the corner of a mission's stamp. */
export function WantButton({
	entryId,
	me,
	party,
}: {
	entryId: string;
	me: PartyMember;
	party: PartyState;
}) {
	const on = (me.wants ?? []).includes(entryId);
	const full = !(on || canWantMore(me));
	const busy = party.busy(`want:${entryId}`);
	return (
		<button
			aria-pressed={on}
			className={`jb-pick pw-pick ${on ? "is-on" : ""}`}
			disabled={busy || full}
			onClick={() => void party.want(entryId, !on)}
			title={full ? `You can suggest ${PARTY_MAX_WANTS} at a time` : undefined}
			type="button"
		>
			<i aria-hidden="true">{on ? <Glyph name="check" /> : null}</i>
			<span>{on ? "Suggested" : "Suggest"}</span>
		</button>
	);
}

/**
 * The top of the picker. For the leader: what the party wants, each with a
 * Pick button. For a member: how many suggestions they have left.
 */
export function SuggestionBoard({
	groups,
	leader,
	locked,
	me,
	onPick,
	picked,
	suggestions,
}: {
	groups: readonly PickGroup[];
	leader: boolean;
	/** True while the leader cannot change the picks (in the queue). */
	locked: boolean;
	me: PartyMember | undefined;
	onPick: (entryId: string) => void;
	picked: readonly string[];
	suggestions: readonly MissionSuggestion[];
}) {
	if (!leader) {
		const used = (me?.wants ?? []).length;
		return (
			<p className="pw-board__mine">
				The leader picks. Tap Suggest on the missions you want: you have{" "}
				{PARTY_MAX_WANTS - used} of {PARTY_MAX_WANTS} left.
			</p>
		);
	}
	const shown = suggestions.flatMap((suggestion) => {
		const entry = findPickEntry(groups, suggestion.entryId);
		return entry ? [{ entry, suggestion }] : [];
	});
	if (shown.length === 0) {
		return null;
	}
	return (
		<section aria-label="Suggested by your party" className="pw-board">
			<h3>Your party suggests</h3>
			<ul>
				{shown.map(({ entry, suggestion }) => {
					const isPicked = picked.includes(entry.id);
					return (
						<li key={entry.id}>
							<span className="pw-tag__faces" aria-hidden="true">
								{suggestion.by.slice(0, 4).map((member) => (
									<Face
										image={member.image}
										key={member.steamId}
										name={member.displayName}
										size={24}
									/>
								))}
							</span>
							<span className="pw-board__line">
								<b>
									{wantCount(suggestion.by.length)} {entry.mapLabel}
								</b>
								<small>
									{entry.title} ·{" "}
									{suggestion.by.map((member) => member.displayName).join(", ")}
								</small>
								<AotTags side={entry.aotSide} size="sm" />
							</span>
							<button
								className={`rn-btn rn-btn--sm ${isPicked ? "" : "rn-btn--go"}`}
								disabled={isPicked || locked}
								onClick={() => onPick(entry.id)}
								type="button"
							>
								{isPicked ? "Picked" : "Pick"}
							</button>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
