"use client";

// A mission's class clears (game-data class-clears.ts): each wave and the
// mission pay once more for every class a merc clears them as, and all nine
// classes pay a bonus. The strip shows each class's waves and mission, and
// the XP the mission still has.

import {
	CLASS_ROSTER_XP,
	CLASS_WAVE_CLEAR_XP,
	classClearClassLabel,
	classClearXpLeft,
	classMissionClearXp,
	missionKey,
	TF_CLASS_IDS,
} from "@renown/game-data";
import Image from "next/image";

import { useClassClears } from "../use-class-clears";
import { CLASS_ICON_URLS, formatNumber } from "./shared";

export function MissionClassClears({
	authenticated,
	popfile,
	waves,
}: {
	authenticated: boolean;
	popfile: string;
	waves: number;
}) {
	const all = useClassClears(authenticated);
	if (waves < 1) {
		return null;
	}
	const missionId = missionKey(popfile);
	const cleared = all?.get(missionId);
	const left = classClearXpLeft(missionId, cleared);
	const done = cleared?.classes.length ?? 0;
	return (
		<div className="ct-sheet__classes">
			<dt>
				Class clears
				<small>
					{authenticated
						? `${done} of ${TF_CLASS_IDS.length} classes · ${formatNumber(left)} XP left`
						: `${formatNumber(left)} XP across the nine classes`}
				</small>
			</dt>
			<dd>
				<ul aria-label="Waves cleared as each class" className="ct-classes">
					{TF_CLASS_IDS.map((classId) => {
						const wavesDone = Math.min(
							cleared?.waves[classId]?.length ?? 0,
							waves
						);
						const mission = cleared?.classes.includes(classId) ?? false;
						const label = classClearClassLabel(classId);
						const state = mission
							? "mission cleared"
							: `${wavesDone} of ${waves} waves`;
						return (
							<li
								className="ct-classes__tile"
								data-done={mission}
								data-started={wavesDone > 0}
								key={classId}
								title={authenticated ? `${label}: ${state}` : label}
							>
								<Image
									alt=""
									height={42}
									src={CLASS_ICON_URLS[classId] ?? ""}
									unoptimized
									width={56}
								/>
								<span className="ct-classes__name">{label}</span>
								<span className="ct-classes__waves">
									{authenticated ? `${wavesDone}/${waves}` : `${waves} waves`}
								</span>
							</li>
						);
					})}
				</ul>
				<small>
					Every class pays {CLASS_WAVE_CLEAR_XP} XP a wave and{" "}
					{formatNumber(classMissionClearXp(waves))} XP for the mission, once.
					All nine pay {formatNumber(CLASS_ROSTER_XP)} XP more
					{cleared?.roster ? ": done" : ""}.
				</small>
			</dd>
		</div>
	);
}
