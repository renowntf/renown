"use client";

// The editor of one mission (renown.tf/workshop/edit/ID): its name, map and
// money, then one wave at a time with its preview, then sharing and the .pop
// file. There is no Save button: every change saves itself, and the line on
// top says so.

import {
	movePlayerMission,
	PLAYER_MISSION_LIMITS,
	PLAYER_MISSION_MAPS,
	playerMissionTotals,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useState } from "react";

import { WORKSHOP_HREF } from "@/lib/site-links";

import { TfDropdown } from "../portal/tf-dropdown";
import { hasMaskedWord } from "./mission-draft";
import { addWave, entrancesLost, putMap } from "./mission-edits";
import { MissionFinish } from "./mission-finish";
import type { SaveState } from "./mission-saver";
import { NumberField } from "./number-field";
import { dropUndos, offerUndo } from "./undo-toast";
import {
	type MissionEditorState,
	useMissionEditor,
} from "./use-mission-editor";
import { WaveEditor } from "./wave-editor";
import { WorkshopSignIn } from "./workshop-sign-in";

const LIMITS = PLAYER_MISSION_LIMITS;
const CREDITS_STEP = 100;
const MAP_OPTIONS = PLAYER_MISSION_MAPS.map(({ id, label }) => ({
	label,
	value: id,
}));

function saveText(save: SaveState): string {
	switch (save.kind) {
		case "waiting":
		case "saving":
			return "Saving...";
		case "saved":
			return "Saved";
		case "retrying":
			return `Not saved yet: ${save.message} Trying again.`;
		case "refused":
			return `Not saved: ${save.message}`;
		default:
			return "Every change saves by itself";
	}
}

function SaveLine({
	onReload,
	save,
}: {
	onReload: () => void;
	save: SaveState;
}) {
	const stuck = save.kind === "refused" && save.over;
	return (
		<p
			className={`ws-save${save.kind === "refused" ? " is-bad" : ""}`}
			role="status"
		>
			{saveText(save)}{" "}
			{stuck ? (
				<button className="rn-textlink" onClick={onReload} type="button">
					Open it again
				</button>
			) : null}
		</p>
	);
}

/** Under a text with a blocked word: what the page and the file will say. */
function MaskedNote({
	editor: { mission, own },
	field,
}: {
	editor: MissionEditorState;
	field: "description" | "title";
}) {
	return hasMaskedWord(field, mission, own?.mission) ? (
		<small role="status">Blocked words are saved as ***</small>
	) : null;
}

function Details({ editor }: { editor: MissionEditorState }) {
	const { edit, mission } = editor;

	function changeMap(map: string) {
		const lost = entrancesLost(mission, map);
		edit((current) => movePlayerMission(current, map));
		if (lost > 0) {
			offerUndo(
				"The map",
				edit,
				(current) => putMap(current, mission),
				`${lost} ${lost === 1 ? "squad uses" : "squads use"} the usual entrance now.`
			);
		}
	}

	return (
		<section aria-label="Mission" className="rn-paper ws-paper ws-details">
			<label className="ws-field">
				<span>Name</span>
				<input
					autoComplete="off"
					className="rn-input"
					maxLength={LIMITS.title}
					onChange={({ target }) =>
						edit((current) => ({ ...current, title: target.value }))
					}
					placeholder="Such as Decoy Disaster"
					value={mission.title}
				/>
				<MaskedNote editor={editor} field="title" />
			</label>
			<TfDropdown
				label="Map"
				onChange={changeMap}
				options={MAP_OPTIONS}
				value={mission.map}
			/>
			<NumberField
				label="Credits to start with"
				max={LIMITS.startingCurrency.max}
				min={0}
				onChange={(startingCurrency) =>
					edit((current) => ({ ...current, startingCurrency }))
				}
				step={CREDITS_STEP}
				value={mission.startingCurrency}
			/>
			<label className="ws-field ws-field--wide">
				<span>What is it like?</span>
				<textarea
					className="rn-input"
					maxLength={LIMITS.description}
					onChange={({ target }) =>
						edit((current) => ({ ...current, description: target.value }))
					}
					rows={3}
					value={mission.description}
				/>
				<MaskedNote editor={editor} field="description" />
			</label>
		</section>
	);
}

function ReadyEditor({
	editor,
	id,
}: {
	editor: MissionEditorState;
	id: string;
}) {
	const { edit, mission } = editor;
	const [picked, setOpen] = useState(0);
	const open = Math.min(picked, Math.max(0, mission.waves.length - 1));
	const totals = playerMissionTotals(mission);
	useEffect(() => dropUndos, []);
	return (
		<>
			<Details editor={editor} />
			<nav aria-label="Waves" className="ws-waves">
				<div className="rn-picks">
					{mission.waves.map((_, index) => (
						<button
							aria-current={index === open ? "true" : undefined}
							className={index === open ? "is-on" : ""}
							// biome-ignore lint/suspicious/noArrayIndexKey: a wave is its number
							key={index}
							onClick={() => setOpen(index)}
							type="button"
						>
							Wave {index + 1}
						</button>
					))}
					{mission.waves.length < LIMITS.waves ? (
						<button
							onClick={() => {
								edit(addWave);
								setOpen(mission.waves.length);
							}}
							type="button"
						>
							Add a wave
						</button>
					) : null}
				</div>
				<p>
					{totals.robots.toLocaleString("en-US")} robots and{" "}
					{totals.currency.toLocaleString("en-US")} credits in all
				</p>
			</nav>
			<WaveEditor
				at={open}
				edit={edit}
				key={open}
				mission={mission}
				onOpen={setOpen}
			/>
			<MissionFinish editor={editor} id={id} />
		</>
	);
}

export function MissionEditor({ id }: { id: string }) {
	const editor = useMissionEditor(id);
	const { phase, reload, save } = editor;
	return (
		<div className="ws">
			<header className="ws-head">
				<Link className="ws-link" href={WORKSHOP_HREF as Route}>
					All your missions
				</Link>
				<h1>{editor.mission.title.trim() || "New mission"}</h1>
				{phase === "ready" ? <SaveLine onReload={reload} save={save} /> : null}
			</header>
			{phase === "loading" ? (
				<p className="ws-save" role="status">
					Opening the mission...
				</p>
			) : null}
			{phase === "failed" ? (
				<div className="rn-paper ws-paper" role="alert">
					<p>The mission did not open. It is still saved.</p>
					<button className="rn-btn" onClick={reload} type="button">
						Try again
					</button>
				</div>
			) : null}
			{phase === "signed-out" ? <WorkshopSignIn /> : null}
			{phase === "ready" ? <ReadyEditor editor={editor} id={id} /> : null}
		</div>
	);
}
