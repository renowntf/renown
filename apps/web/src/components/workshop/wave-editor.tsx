"use client";

// The open wave: its preview (the wave bar and a robot in 3D) beside the
// squads that make it. On a phone the preview comes first.

import {
	PLAYER_MISSION_LIMITS,
	type PlayerMission,
	type PlayerMissionWave,
} from "@renown/game-data";
import { useState } from "react";
import { toast } from "sonner";

import {
	addSquad,
	changeSquad,
	changeWave,
	copySquad,
	copyWave,
	moveSquad,
	moveWave,
	removeSquad,
	removeWave,
	swapRobot,
} from "./mission-edits";
import { NumberField } from "./number-field";
import { RobotPicker } from "./robot-picker";
import { SquadCard } from "./squad-card";
import { RobotShow, shownRobot, tankHealthIn, WaveBar } from "./wave-preview";

const LIMITS = PLAYER_MISSION_LIMITS;
const CREDITS_STEP = 50;

type Edit = (change: (mission: PlayerMission) => PlayerMission) => void;

/** Says what went, and puts the mission back as it was on Undo. */
function removed(what: string, before: PlayerMission, edit: Edit) {
	toast(`${what} removed.`, {
		action: { label: "Undo", onClick: () => edit(() => before) },
	});
}

function WavePreview({ at, wave }: { at: number; wave: PlayerMissionWave }) {
	const [picked, setPicked] = useState<string | null>(null);
	const robot = shownRobot([wave], picked);
	return (
		<section aria-label="Preview" className="ws-preview">
			<WaveBar
				label={`Robots of wave ${at + 1}`}
				onPick={setPicked}
				picked={robot?.id ?? null}
				wave={wave}
			/>
			{robot ? (
				<RobotShow health={tankHealthIn([wave])} robot={robot} />
			) : null}
		</section>
	);
}

export function WaveEditor({
	at,
	edit,
	mission,
	onOpen,
}: {
	at: number;
	edit: Edit;
	mission: PlayerMission;
	/** Opens another wave. */
	onOpen: (at: number) => void;
}) {
	/** The squad that gets another robot, "new" for one more squad. */
	const [picking, setPicking] = useState<number | "new" | null>(null);
	const wave = mission.waves[at];
	if (!wave) {
		return null;
	}
	const full = wave.squads.length >= LIMITS.squads;
	const change = (next: (wave: PlayerMissionWave) => PlayerMissionWave) =>
		edit((current) => changeWave(current, at, next));

	function pick(robot: string) {
		const target = picking;
		setPicking(null);
		if (target === "new") {
			change((current) => addSquad(current, robot));
		} else if (target !== null) {
			change((current) => {
				const squad = current.squads[target];
				return squad
					? changeSquad(current, target, swapRobot(squad, robot, mission.map))
					: current;
			});
		}
	}

	return (
		<div className="ws-wave">
			<WavePreview at={at} wave={wave} />
			<section
				aria-label={`Wave ${at + 1}`}
				className="rn-paper ws-paper ws-wave__squads"
			>
				<header className="ws-wave__head">
					<h2>Wave {at + 1}</h2>
					<NumberField
						label="Credits it drops"
						max={LIMITS.waveCurrency.max}
						min={0}
						onChange={(currency) =>
							change((current) => ({ ...current, currency }))
						}
						step={CREDITS_STEP}
						value={wave.currency}
					/>
				</header>
				<ol className="ws-squads">
					{wave.squads.map((squad, index) => (
						<SquadCard
							first={index === 0}
							full={full}
							// biome-ignore lint/suspicious/noArrayIndexKey: a squad has no id, its place is what it is
							key={index}
							last={index === wave.squads.length - 1}
							map={mission.map}
							number={index + 1}
							onChange={(next) =>
								change((current) => changeSquad(current, index, next))
							}
							onCopy={() => change((current) => copySquad(current, index))}
							onMove={(by) =>
								change((current) => moveSquad(current, index, by))
							}
							onRemove={() => {
								removed(`Squad ${index + 1}`, mission, edit);
								change((current) => removeSquad(current, index));
							}}
							onSwap={() => setPicking(index)}
							squad={squad}
						/>
					))}
				</ol>
				{full ? (
					<p className="ws-note">
						A wave has {LIMITS.squads} squads at most.
					</p>
				) : (
					<button
						className="rn-btn"
						onClick={() => setPicking("new")}
						type="button"
					>
						Add a squad
					</button>
				)}
				<footer className="ws-tools">
					{at > 0 ? (
						<button
							className="rn-textlink"
							onClick={() => {
								edit((current) => moveWave(current, at, -1));
								onOpen(at - 1);
							}}
							type="button"
						>
							Move wave earlier
						</button>
					) : null}
					{at < mission.waves.length - 1 ? (
						<button
							className="rn-textlink"
							onClick={() => {
								edit((current) => moveWave(current, at, 1));
								onOpen(at + 1);
							}}
							type="button"
						>
							Move wave later
						</button>
					) : null}
					{mission.waves.length < LIMITS.waves ? (
						<button
							className="rn-textlink"
							onClick={() => {
								edit((current) => copyWave(current, at));
								onOpen(at + 1);
							}}
							type="button"
						>
							Copy wave
						</button>
					) : null}
					{mission.waves.length > 1 ? (
						<button
							className="rn-textlink"
							onClick={() => {
								removed(`Wave ${at + 1}`, mission, edit);
								edit((current) => removeWave(current, at));
								onOpen(Math.max(0, at - 1));
							}}
							type="button"
						>
							Remove wave
						</button>
					) : null}
				</footer>
			</section>
			{picking === null ? null : (
				<RobotPicker
					onClose={() => setPicking(null)}
					onPick={pick}
					picked={
						picking === "new" ? null : (wave.squads[picking]?.robot ?? null)
					}
				/>
			)}
		</div>
	);
}
