// The merc's season pass level and XP: the pass API's, else the snapshot's
// season XP while signed in. Null level when signed out.

import type { PortalSnapshot } from "@renown/game-data";
import { BATTLE_PASS_LEVELS, battlePassProgress } from "@renown/game-data";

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
	state: SeasonPassState | null,
	authenticated: boolean,
	progress: PortalSnapshot["progression"]
): PassLevel {
	let level: number | null = null;
	let xpInto = 0;
	let xpStep = 0;
	if (state) {
		level = state.level;
		xpStep = levelStep(level);
		xpInto = Math.max(0, xpStep - state.xpToNext);
	} else if (authenticated) {
		const fromXp = battlePassProgress(progress.seasonXp);
		level = Math.max(
			fromXp.level,
			Math.min(BATTLE_PASS_LEVELS, progress.seasonLevel)
		);
		xpStep = levelStep(level);
		xpInto = level === fromXp.level ? fromXp.xpIntoLevel : 0;
	}
	return {
		atCap: level !== null && level >= BATTLE_PASS_LEVELS,
		level,
		xpInto,
		xpStep,
	};
}
