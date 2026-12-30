"use client";

// Taunts on the end screen (components/portal/run-debrief.tsx): the same
// taunt bar as the lobby, under the squad, and the victory pose: on a won
// run your merc plays the taunt you chose for it in the taunt shop (your
// class's own taunt until you choose one), once, as soon as it stands there.
// Both go by the class you played the run as: a taunt of another class is
// not on the bar, and your class's own taunt stands in for it as the pose.
//
// The others play theirs as well: GET /api/renown/cosmetics/victory answers
// the pose each chose. One who chose none plays their class's own taunt.

import { useEffect, useState } from "react";

import { askCosmetics } from "../cosmetics/cosmetics-request";
import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { tauntsOwned } from "../cosmetics/types";
import type { LineupTaunt } from "../squad/lineup-taunt";
import { lineupTauntOf } from "./play-taunt";
import { TauntBar } from "./taunt-bar";
import { victoryTaunt } from "./taunt-bar-slots";
import { useTauntBar } from "./use-taunt-bar";
import { parseVictoryAnswer, squadVictoryTaunt } from "./victory-answer";

import "../../styles/lobby-taunts.css";

const NONE: readonly LineupTaunt[] = [];

/** A merc of the lineup, as far as a victory pose needs to know them. */
interface VictoryMerc {
	classId: string | null;
	key: string;
	steamId?: string | null;
	you?: boolean;
}

/** The victory pose each of these mercs chose, by Steam id; null until the
 * API answered. One that cannot be read counts as none chosen. */
function useChosen(ids: string): ReadonlyMap<string, string> | null {
	const [chosen, setChosen] = useState<ReadonlyMap<string, string> | null>(
		null
	);
	useEffect(() => {
		if (!ids) {
			return;
		}
		let live = true;
		void askCosmetics(`/victory?ids=${ids}`).then((reply) => {
			if (live) {
				setChosen(parseVictoryAnswer(reply?.ok ? reply.answer : null));
			}
		});
		return () => {
			live = false;
		};
	}, [ids]);
	return chosen;
}

/**
 * The victory poses of a won run, as the lineup plays them; none when the
 * run was lost. Yours waits while your items are still loading (so a taunt
 * you chose is never replaced by the default one), and the others' until the
 * API said what they chose.
 */
export function useVictoryTaunts(
	mercs: readonly VictoryMerc[],
	won: boolean
): readonly LineupTaunt[] {
	const me = mercs.find((merc) => merc.you);
	const { answer } = useMyCosmetics(me !== undefined);
	const save = useTauntBar();
	const others = won ? mercs.filter((merc) => !merc.you && merc.steamId) : [];
	const chosen = useChosen(others.map((merc) => merc.steamId).join(","));
	if (!won) {
		return NONE;
	}
	const mine =
		me && answer.status !== "loading"
			? [
					lineupTauntOf(
						me.key,
						victoryTaunt(
							tauntsOwned(answer.status === "ready" ? answer.data : null),
							save,
							me.classId
						)
					),
				]
			: [];
	const theirs = chosen
		? others.map((merc) =>
				lineupTauntOf(
					merc.key,
					squadVictoryTaunt(chosen.get(merc.steamId ?? ""), merc.classId)
				)
			)
		: [];
	return [...mine, ...theirs];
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
