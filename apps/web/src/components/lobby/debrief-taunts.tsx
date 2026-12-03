"use client";

// Taunts on the end screen (components/portal/run-debrief.tsx): the same
// taunt bar as the lobby, under the squad, and the victory pose: on a won
// run your merc plays the taunt you chose for it in the taunt shop (your
// class's own taunt until you choose one), once, as soon as it stands there.
// Both go by the class you played the run as: a taunt of another class is
// not on the bar, and your class's own taunt stands in for it as the pose.
//
// Only your own merc plays here today. The others play theirs once the API
// carries each merc's choice.

import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import type { LineupTaunt } from "../squad/lineup-taunt";
import { TauntBar } from "./taunt-bar";
import { victoryTaunt } from "./taunt-bar-slots";
import { useTauntBar } from "./use-taunt-bar";

import "../../styles/lobby-taunts.css";

/**
 * Your victory pose for a run, as the lineup plays it; null when the run was
 * lost, when you are not in the squad, or while your items are still loading
 * (so a taunt you chose is never replaced by the default one). `classId` is
 * your merc's class in the lineup; null plays whatever you chose.
 */
export function useVictoryTaunt(
	mercKey: string | null,
	won: boolean,
	classId: string | null
): LineupTaunt | null {
	const { answer } = useMyCosmetics(mercKey !== null);
	const save = useTauntBar();
	if (!(mercKey && won) || answer.status === "loading") {
		return null;
	}
	const taunt = victoryTaunt(
		answer.status === "ready" ? answer.data.owned : [],
		save,
		classId
	);
	return {
		file: taunt.file,
		loops: taunt.loops,
		mercKey,
		seconds: taunt.seconds,
	};
}

/** The taunt button and its bar, under the squad. */
export function DebriefTaunts({
	classId,
	mercKey,
}: {
	/** Your merc's class in the lineup; null shows every taunt. */
	classId: string | null;
	mercKey: string;
}) {
	return (
		<div className="db-taunt">
			<TauntBar authenticated classId={classId} mercKey={mercKey} />
		</div>
	);
}
