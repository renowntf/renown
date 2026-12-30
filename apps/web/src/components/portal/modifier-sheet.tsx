"use client";

// The mission picker's Modifiers sheet (owner, 13 Dec 2026): every modifier a
// playlist on the board can roll, what it does, and which playlists roll it
// and how often (game-data modifier-rolls.ts). A playlist whose window runs
// it right now is marked On now. It opens over the picker, which stays open.

import {
	type PlaylistState,
	type PossibleModifier,
	possibleModifiers,
} from "@renown/game-data";

import { ModifierGlyph, modifierLook } from "./modifier-tag";
import { PartySheet, SheetHead } from "./party-parts";

import "../../styles/modifier-sheet.css";

function isOn(state: PlaylistState | undefined, id: string): boolean {
	return Boolean(
		state && (state.current.modifiers as readonly string[]).includes(id)
	);
}

function ModifierItem({
	entry,
	states,
}: {
	entry: PossibleModifier;
	states: ReadonlyMap<string, PlaylistState>;
}) {
	const { modifier, rolls } = entry;
	const look = modifierLook(modifier.id);
	const live = rolls.some((roll) =>
		isOn(states.get(roll.playlistId), modifier.id)
	);
	return (
		<li
			className={`mpm-item ${live ? "is-live" : ""}`}
			data-mod={look}
			data-testid={`modifier-${modifier.id}`}
		>
			<header className="mpm-item__head">
				<h3 className="rn-tag rn-mod" data-mod={look}>
					<ModifierGlyph id={modifier.id} />
					{modifier.label}
				</h3>
				{live ? <span className="rn-tag rn-tag--gold">On now</span> : null}
			</header>
			<p className="mpm-item__short">{modifier.short}</p>
			<p className="mpm-item__text">{modifier.description}</p>
			<ul
				aria-label={`Playlists that roll ${modifier.label}`}
				className="mpm-rolls"
			>
				{rolls.map((roll) => {
					const state = states.get(roll.playlistId);
					const on = isOn(state, modifier.id);
					return (
						<li
							className={on ? "is-on" : ""}
							data-accent={state?.playlist.accent}
							key={`${roll.playlistId}:${roll.when}`}
						>
							<b>{state?.playlist.label ?? roll.playlistId}</b>
							<span>{on ? "On now" : roll.when}</span>
						</li>
					);
				})}
			</ul>
		</li>
	);
}

export function ModifierSheet({
	onClose,
	playlists,
}: {
	onClose: () => void;
	playlists: readonly PlaylistState[];
}) {
	const list = possibleModifiers(playlists.map((state) => state.playlist.id));
	const states = new Map(
		playlists.map((state) => [state.playlist.id as string, state])
	);
	return (
		<PartySheet
			className="mpick mpm"
			label="Possible modifiers"
			onClose={onClose}
		>
			<SheetHead label="Find a game" onClose={onClose}>
				Modifiers
			</SheetHead>
			<p className="mpm-lede">
				Each playlist rolls its own on its own clock. A rolled modifier runs for
				every mission in that playlist until it turns over.
			</p>
			<ul className="mpm-list">
				{list.map((entry) => (
					<ModifierItem entry={entry} key={entry.modifier.id} states={states} />
				))}
			</ul>
		</PartySheet>
	);
}
