// The merc's season pass level and XP: the pass API's, else the snapshot's
// season XP while signed in, never past the pass's last level. Null level
// when signed out.

import type { PortalSnapshot } from "@renown/game-data";
import { battlePassProgress } from "@renown/game-data";

import { levelStep, type SeasonPassState } from "../season-pass-view";

export interface PassLevel {
	/** Every level is reached. */
	atCap: boolean;
	level: number | null;
	/** XP into the current level and the size of its step. */
	xpInto: number;
	xpStep: number;
}

export function passLevel(
	levels: number,
	state: SeasonPassState | null,
	authenticated: boolean,
	progress: PortalSnapshot["progression"]
): PassLevel {
	let level: number | null = null;
	let xpInto = 0;
	let xpStep = 0;
	if (state) {
		level = Math.min(levels, state.level);
		xpStep = levelStep(level, levels);
		xpInto = Math.max(0, xpStep - state.xpToNext);
	} else if (authenticated) {
		const fromXp = battlePassProgress(progress.seasonXp, levels);
		level = Math.max(fromXp.level, Math.min(levels, progress.seasonLevel));
		xpStep = levelStep(level, levels);
		xpInto = level === fromXp.level ? fromXp.xpIntoLevel : 0;
	}
	return {
		atCap: level !== null && level >= levels,
		level,
		xpInto,
		xpStep,
	};
}
