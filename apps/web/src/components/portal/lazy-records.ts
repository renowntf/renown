"use client";

// The records screens behind the hub, each its own chunk: a mission's board,
// a run, a merc's page (with the showcase and the Collector's Book), a map's
// profile (with the robot roster), the Gauntlet and the modes. The hub at
// /records draws none of them, so it does not wait for their code;
// warm-later.ts fetches them after the page, so opening one does not wait
// either. An address of one of them starts its chunk with the page's own code
// (records-ahead.ts). The import stands inside dynamic(), as in lazy-home.ts.

import dynamic from "next/dynamic";

import { warmLater } from "../shell/warm-later";

export const RecordsBoard = dynamic(() =>
	import("./records-board").then((module) => module.RecordsBoard)
);
export const RecordsGauntlet = dynamic(() =>
	import("./records-gauntlet").then((module) => module.RecordsGauntlet)
);
export const RecordsMap = dynamic(() =>
	import("./records-map").then((module) => module.RecordsMap)
);
export const RecordsModes = dynamic(() =>
	import("./records-modes").then((module) => module.RecordsModes)
);
export const RecordsPlayer = dynamic(() =>
	import("./records-player").then((module) => module.RecordsPlayer)
);
export const RecordsRun = dynamic(() =>
	import("./records-run").then((module) => module.RecordsRun)
);

warmLater(
	() => import("./records-board"),
	() => import("./records-map"),
	() => import("./records-player"),
	() => import("./records-run"),
	() => import("./records-gauntlet"),
	() => import("./records-modes")
);
