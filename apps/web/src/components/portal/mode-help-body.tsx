"use client";

// The text of the "?" card (mode-help.tsx): how the mode plays, with its
// drawing, its facts and the modifiers it can roll. Its own chunk, since the
// card opens on demand.

import type { PlaylistDefinition } from "@renown/game-data";
import { possibleModifiers } from "@renown/game-data";
import type { ReactNode } from "react";

import { FactGlyph } from "../fact-glyph";
import { modeHelpFacts } from "./mode-help-facts";
import { ModePlan } from "./mode-plan";
import { ModifierGlyph, modifierLook } from "./modifier-tag";

import "../../styles/mode-plan.css";

/** How the mode plays: its lines, facts, rules and the modifiers it rolls.
 * In the phone's drawer a modifier's description, a hover tip on a wide
 * screen, is written out under it, since a finger has no hover. */
export function ModeHelpBody({
	docs = null,
	drawer,
	modifiers,
	playlist,
}: {
	/** The link to the full rules, where the card has no foot for it. */
	docs?: ReactNode;
	drawer: boolean;
	modifiers: readonly string[];
	playlist: PlaylistDefinition;
}) {
	const lines =
		playlist.versusStock.length > 0 ? playlist.versusStock : playlist.rules;
	const rollable = possibleModifiers([playlist.id]);
	return (
		<div className="mh-card__body">
			<p className="mh-card__tagline">{playlist.tagline}</p>
			<p className="mh-card__lede">{playlist.description}</p>
			<ModePlan compact mode={playlist.id} />
			<dl className="mh-facts">
				{modeHelpFacts(playlist, modifiers).map((fact) => (
					<div key={fact.label}>
						<FactGlyph name={fact.glyph} />
						<dt>{fact.label}</dt>
						<dd>{fact.value}</dd>
					</div>
				))}
			</dl>
			<h3 className="mh-card__sub">Not like stock MvM</h3>
			<ul className="mh-lines">
				{lines.map((line) => (
					<li key={line}>{line}</li>
				))}
			</ul>
			{rollable.length > 0 ? (
				<>
					<h3 className="mh-card__sub">Modifiers it can roll</h3>
					<ul className="mh-mods">
						{rollable.map(({ modifier, rolls }) => {
							const on = modifiers.includes(modifier.id);
							return (
								<li
									className={on ? "is-on" : ""}
									data-mod={modifierLook(modifier.id)}
									key={modifier.id}
									title={drawer ? undefined : modifier.description}
								>
									<b>
										<ModifierGlyph id={modifier.id} />
										{modifier.label}
									</b>
									<span>
										{on ? "On now" : (rolls[0]?.when ?? modifier.short)}
									</span>
									{drawer ? (
										<p className="mh-mods__about">{modifier.description}</p>
									) : null}
								</li>
							);
						})}
					</ul>
				</>
			) : null}
			{docs}
		</div>
	);
}
