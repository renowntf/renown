"use client";

// One squad of a wave: which robot, how many, and when and where they come.

import {
	PLAYER_MISSION_LIMITS,
	PLAYER_MISSION_SKILLS,
	PLAYER_MISSION_TANK,
	type PlayerMissionSkill,
	type PlayerMissionSquad,
	playerMissionEntrances,
	playerMissionRobot,
	squadEntrance,
} from "@renown/game-data";
import { useRef } from "react";

import { TfDropdown } from "../portal/tf-dropdown";
import { typedTogether } from "./mission-edits";
import { NumberField } from "./number-field";
import { WorkshopHead } from "./wave-preview";

const LIMITS = PLAYER_MISSION_LIMITS;
/** The dropdown's word for "leave it to the robot" or "to the map". */
const USUAL = "usual";
const TANK_HEALTH_STEP = 1000;

const SKILL_LABELS: Record<PlayerMissionSkill, string> = {
	easy: "Easy",
	expert: "Expert",
	hard: "Hard",
	normal: "Normal",
};
const SKILL_OPTIONS = [
	{ label: "The robot's own", value: USUAL },
	...PLAYER_MISSION_SKILLS.map((value) => ({
		label: SKILL_LABELS[value],
		value,
	})),
];

export function SquadCard({
	first,
	full,
	last,
	map,
	number,
	onChange,
	onCopy,
	onMove,
	onRemove,
	onSwap,
	squad,
}: {
	first: boolean;
	/** The wave has all the squads it can have. */
	full: boolean;
	last: boolean;
	map: string;
	number: number;
	onChange: (change: Partial<PlayerMissionSquad>) => void;
	onCopy: () => void;
	onMove: (by: -1 | 1) => void;
	onRemove: () => void;
	/** Opens the robot picker for this squad. */
	onSwap: () => void;
	squad: PlayerMissionSquad;
}) {
	/** The squad as it was when somebody last began to type a number. */
	const before = useRef(squad);
	const remember = () => {
		before.current = squad;
	};
	const robot = playerMissionRobot(squad.robot);
	if (!robot) {
		return null;
	}
	const tank = squad.robot === PLAYER_MISSION_TANK;
	const entrances = playerMissionEntrances(map, squad.robot);
	const usual = entrances.find(
		({ id }) => id === squadEntrance(map, { ...squad, where: null })
	);
	return (
		<li className="ws-squad" data-kind={robot.robot.kind}>
			<header className="ws-squad__head">
				<span className="ws-squad__plate">
					<WorkshopHead robot={robot} size={48} />
				</span>
				<div>
					<small>Squad {number}</small>
					<h3>{robot.name}</h3>
				</div>
				<button className="rn-btn rn-btn--sm" onClick={onSwap} type="button">
					Change robot
				</button>
			</header>
			<div className="ws-squad__fields">
				<NumberField
					label={tank ? "Tanks" : "Robots"}
					max={(tank ? LIMITS.tanks : LIMITS.count).max}
					min={1}
					onChange={(count) => onChange({ count })}
					value={squad.count}
				/>
				{tank ? (
					<NumberField
						label="Health of each"
						max={LIMITS.tankHealth.max}
						min={LIMITS.tankHealth.min}
						onChange={(tankHealth) => onChange({ tankHealth })}
						step={TANK_HEALTH_STEP}
						value={squad.tankHealth ?? LIMITS.tankHealth.min}
					/>
				) : (
					<NumberField
						label="Walk in together"
						max={LIMITS.atOnce.max}
						min={1}
						onChange={(batch) =>
							onChange(typedTogether(before.current, { batch }))
						}
						onFocus={remember}
						value={squad.batch}
					/>
				)}
				{/* With one Tank at once, the next one waits until it is gone,
				    however short the time between them is. */}
				<NumberField
					label="On the map at once"
					max={(tank ? LIMITS.tanks : LIMITS.atOnce).max}
					min={1}
					onChange={(atOnce) =>
						onChange(typedTogether(before.current, { atOnce }))
					}
					onFocus={remember}
					value={squad.atOnce}
				/>
				<NumberField
					label="First comes after, seconds"
					max={LIMITS.wait.max}
					min={0}
					onChange={(wait) => onChange({ wait })}
					value={squad.wait}
				/>
				<NumberField
					label={tank ? "Between Tanks, seconds" : "Between groups, seconds"}
					max={LIMITS.gap.max}
					min={0}
					onChange={(gap) => onChange({ gap })}
					value={squad.gap}
				/>
				<TfDropdown
					label={tank ? "Path" : "Entrance"}
					onChange={(where) =>
						onChange({ where: where === USUAL ? null : where })
					}
					options={[
						{ label: `Usual${usual ? `: ${usual.label}` : ""}`, value: USUAL },
						...entrances.map(({ id, label }) => ({ label, value: id })),
					]}
					size="sm"
					value={squad.where ?? USUAL}
				/>
				{tank ? null : (
					<TfDropdown
						label="Skill"
						onChange={(value) =>
							onChange({
								skill:
									PLAYER_MISSION_SKILLS.find((skill) => skill === value) ??
									null,
							})
						}
						options={SKILL_OPTIONS}
						size="sm"
						value={squad.skill ?? USUAL}
					/>
				)}
			</div>
			{first ? null : (
				<label className="ws-check">
					<input
						checked={squad.afterLast}
						onChange={({ target }) => onChange({ afterLast: target.checked })}
						type="checkbox"
					/>
					<span>Wait until the squad above is destroyed</span>
				</label>
			)}
			<footer className="ws-tools">
				{first ? null : (
					<button
						className="rn-textlink"
						onClick={() => onMove(-1)}
						type="button"
					>
						Move up
					</button>
				)}
				{last ? null : (
					<button
						className="rn-textlink"
						onClick={() => onMove(1)}
						type="button"
					>
						Move down
					</button>
				)}
				{full ? null : (
					<button className="rn-textlink" onClick={onCopy} type="button">
						Copy
					</button>
				)}
				<button className="rn-textlink" onClick={onRemove} type="button">
					Remove
				</button>
			</footer>
		</li>
	);
}
