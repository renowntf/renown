"use client";

// The shelves of the Loadout behind the class screen, each its own chunk: the
// lobby backgrounds, the locker's shelves, the taunts, and the sheet of a
// weapon's finishes. The class screen draws none of them, so it does not wait
// for their code; warm-later.ts fetches them after the page, so opening one
// does not wait either. A shelf opened from its own address is still drawn on
// the server. The import stands inside dynamic(), as in lazy-home.ts.

import dynamic from "next/dynamic";

import { warmLater } from "../shell/warm-later";

export const LobbyLooks = dynamic(() =>
	import("../lobby/lobby-looks").then((module) => module.LobbyLooks)
);
export const LockerView = dynamic(() =>
	import("./locker-view").then((module) => module.LockerView)
);
export const LoadoutTaunts = dynamic(() =>
	import("./loadout-taunts").then((module) => module.LoadoutTaunts)
);
/** Opened by a click, so the server never draws it. */
export const FinishDialog = dynamic(
	() => import("./loadout-finish-dialog").then((module) => module.FinishDialog),
	{ ssr: false }
);

warmLater(
	// Shown by the class screen itself, over a weapon (weapon-mastery.tsx).
	() => import("./weapon-item-lines"),
	() => import("./locker-view"),
	() => import("../lobby/lobby-looks"),
	() => import("./loadout-taunts"),
	() => import("./loadout-finish-dialog")
);
