"use client";

// The mission picker, like TF2 Casual's map selection: every mission in
// rotation, grouped by playlist, each with a checkbox. The queue puts the
// party on any one of the picked missions. Nothing picked means any mission.

import type {
	PartyMember,
	PartyStatus,
	PlaylistEntry,
	PlaylistState,
} from "@renown/game-data";
import { QUEUE_MAX_ENTRIES, resolveSelection } from "@renown/game-data";
import Image from "next/image";
import { useEffect, useRef } from "react";

import {
	clearedBy,
	groupPickState,
	isPartyLeader,
	type PickGroup,
	partyMembers,
	pickableIds,
	pickGroups,
	pickSkipped,
	queueSummary,
	togglePicks,
} from "../party-view";
import { entryFacts, mapHeroImage } from "../playlist-data";
import type { PartyState } from "../use-party";
import { Face, PartySheet, SheetHead } from "./party-parts";
import { Breakable, Coin, Glyph } from "./shared";

function GroupBox({
	disabled,
	group,
	onChange,
	picked,
}: {
	disabled: boolean;
	group: PickGroup;
	onChange: (on: boolean) => void;
	picked: readonly string[];
}) {
	const ref = useRef<HTMLInputElement>(null);
	const state = groupPickState(picked, group);
	useEffect(() => {
		if (ref.current) {
			ref.current.indeterminate = state === "some";
		}
	}, [state]);
	return (
		<label className="pt-group__all">
			<input
				checked={state === "all"}
				disabled={disabled}
				onChange={(event) => onChange(event.target.checked)}
				ref={ref}
				type="checkbox"
			/>
			<span>All {group.playlist.label}</span>
		</label>
	);
}

function ClearedMark({
	cleared,
	party,
}: {
	cleared: readonly PartyMember[];
	party: boolean;
}) {
	if (cleared.length === 0) {
		return null;
	}
	if (!party) {
		return (
			<span className="pt-tile__tick" title="You cleared it">
				<Glyph name="check" />
				<span className="sr-only">You cleared it</span>
			</span>
		);
	}
	const names = cleared.map((member) => member.displayName).join(", ");
	return (
		<span className="pt-tile__cleared" title={`Cleared by ${names}`}>
			{cleared.map((member) => (
				<Face
					image={member.image}
					key={member.steamId}
					name={member.displayName}
					size={22}
				/>
			))}
			<span className="sr-only">Cleared by {names}</span>
		</span>
	);
}

function Tile({
	checked,
	cleared,
	disabled,
	entry,
	inParty,
	onChange,
	skipped,
}: {
	checked: boolean;
	cleared: readonly PartyMember[];
	disabled: boolean;
	entry: PlaylistEntry;
	inParty: boolean;
	onChange: (on: boolean) => void;
	skipped: boolean;
}) {
	return (
		<li>
			<label
				className={`rn-paper pt-tile ${checked ? "is-on" : ""} ${skipped ? "is-skipped" : ""}`}
			>
				<span className="pt-tile__photo">
					<Image
						alt=""
						fill
						sizes="(max-width: 760px) 45vw, 200px"
						src={mapHeroImage(entry.mapId)}
					/>
					<input
						checked={checked}
						disabled={disabled}
						onChange={(event) => onChange(event.target.checked)}
						type="checkbox"
					/>
					<ClearedMark cleared={cleared} party={inParty} />
				</span>
				<b>
					<Breakable text={entry.title} />
				</b>
				<small>{[entry.mapLabel, ...entryFacts(entry)].join(" · ")}</small>
				{skipped ? (
					<small className="pt-tile__skip">Cleared by all</small>
				) : null}
			</label>
		</li>
	);
}

export function PartyPicker({
	party,
	playlists,
	status,
}: {
	party: PartyState;
	playlists: readonly PlaylistState[];
	status: PartyStatus;
}) {
	const groups = pickGroups(playlists);
	const available = pickableIds(groups);
	const members = partyMembers(status);
	const selection = party.selection;
	const resolved = resolveSelection(
		selection,
		available,
		members.map((member) => member.cleared)
	);
	const summary = queueSummary(selection, resolved, available.length);
	const leader = isPartyLeader(status);
	const queued = status.queue !== null;
	const locked = !leader || queued;
	const picked = selection.entryIds.filter((id) => available.includes(id));
	const atLimit = picked.length >= QUEUE_MAX_ENTRIES;
	const inParty = members.length > 1;
	const close = () => party.openPanel(null);

	function pick(ids: readonly string[], on: boolean) {
		party.setSelection({
			...selection,
			entryIds: togglePicks(selection.entryIds, available, ids, on),
		});
	}

	let note: string | null = null;
	if (queued) {
		note = "The party is in the queue. Leave it to change the missions.";
	} else if (!leader) {
		note = "The party leader picks the missions";
	}

	return (
		<PartySheet className="pt-picker" label="Pick missions" onClose={close}>
			<SheetHead label="Find a game" onClose={close}>
				Missions
			</SheetHead>

			<div className="pt-picker__bar">
				<p aria-live="polite" className="pt-picker__sum">
					<b>{summary.title}</b>
					<small>{summary.detail}</small>
				</p>
				<label className="pt-switch">
					<input
						checked={selection.pick === "uncompleted"}
						disabled={locked}
						onChange={(event) =>
							party.setSelection({
								...selection,
								pick: event.target.checked ? "uncompleted" : "chosen",
							})
						}
						role="switch"
						type="checkbox"
					/>
					<span aria-hidden="true" className="pt-switch__track" />
					<span>Only uncompleted</span>
				</label>
			</div>
			{note ? <p className="pt-picker__note">{note}</p> : null}
			{atLimit && !locked ? (
				<p className="pt-picker__note">
					That is the most one queue can name ({QUEUE_MAX_ENTRIES}).
				</p>
			) : null}

			<div className="pt-picker__groups">
				{groups.map((group) => (
					<fieldset className="pt-group" key={group.playlist.id}>
						<legend className="pt-group__head">
							<Coin glyph={group.playlist.id} />
							<span>{group.playlist.label}</span>
						</legend>
						<GroupBox
							disabled={locked}
							group={group}
							onChange={(on) =>
								pick(
									group.entries.map((entry) => entry.id),
									on
								)
							}
							picked={picked}
						/>
						<ul className="pt-tiles">
							{group.entries.map((entry) => {
								const checked = picked.includes(entry.id);
								return (
									<Tile
										checked={checked}
										cleared={clearedBy(entry.id, members)}
										disabled={locked || (atLimit && !checked)}
										entry={entry}
										inParty={inParty}
										key={entry.id}
										onChange={(on) => pick([entry.id], on)}
										skipped={pickSkipped(entry.id, selection, resolved, picked)}
									/>
								);
							})}
						</ul>
					</fieldset>
				))}
			</div>

			<footer className="pt-picker__foot">
				<button
					className="rn-btn rn-btn--sm"
					disabled={locked || picked.length === 0}
					onClick={() => party.setSelection({ ...selection, entryIds: [] })}
					type="button"
				>
					Clear picks
				</button>
				<button
					className="rn-btn rn-btn--sm rn-btn--red"
					onClick={close}
					type="button"
				>
					Done
				</button>
			</footer>
		</PartySheet>
	);
}
