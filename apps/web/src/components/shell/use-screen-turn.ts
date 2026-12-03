"use client";

// Which way a screen comes in. The screens stand in the menu's order, the
// lobby first; one further along comes in from the right, one further back
// from the left, as a game's menu turns its pages.

import { useState } from "react";

export type ScreenTurn = "first" | "fwd" | "back";

/** `place` is the screen's place in the menu, -1 for the lobby. */
export function useScreenTurn(place: number): ScreenTurn {
	const [seen, setSeen] = useState<{ place: number; turn: ScreenTurn }>({
		place,
		turn: "first",
	});
	if (seen.place === place) {
		return seen.turn;
	}
	// A new screen: remember it now, so the same render already turns.
	const turn: ScreenTurn = place > seen.place ? "fwd" : "back";
	setSeen({ place, turn });
	return turn;
}
