// The game modes a Collector's Book entry comes from, so the Map stamps and
// Enemies chapters can be read one mode at a time. A map or robot is in a
// mode when that mode's pool runs it: stock missions run in Mann vs.
// Machine and Expeditions, an Attack on Teufort route on its side (Defend in
// Missions, Attack in Invasion), a pool map in Expeditions too.

import type { MvmRobotSighting } from "@renown/game-data";
import {
	AOT_MISSION_ROUTES,
	AOT_POOL_ROUTES,
	isExpeditionAotMap,
} from "@renown/game-data";

export type BookMode =
	| "mvm"
	| "aot-defend"
	| "invasion"
	| "expeditions"
	| "community";

export interface BookModeOption {
	id: BookMode;
	label: string;
}

/** Every mode, in the order the filter shows them. */
export const BOOK_MODES: readonly BookModeOption[] = [
	{ id: "mvm", label: "Mann vs. Machine" },
	{ id: "aot-defend", label: "AOT Defend" },
	{ id: "invasion", label: "Invasion" },
	{ id: "expeditions", label: "Expeditions" },
	{ id: "community", label: "Community" },
];

/** The modes of these entries, in the filter's order. */
export function bookModesOf(
	items: readonly { modes?: readonly BookMode[] }[]
): readonly BookModeOption[] {
	const used = new Set(items.flatMap((item) => item.modes ?? []));
	return BOOK_MODES.filter((mode) => used.has(mode.id));
}

const AOT_ROUTES_ALL = [...AOT_MISSION_ROUTES, ...AOT_POOL_ROUTES];

/** The modes a stock Mann vs. Machine mission runs in. */
export const STOCK_MODES: readonly BookMode[] = ["mvm", "expeditions"];

/** The modes that run AOT routes loading one of these population files (a
 * route's popfile; Defend and Attack share one). */
export function aotModesOf(popfiles: Iterable<string>): BookMode[] {
	const wanted = new Set(popfiles);
	const modes = new Set<BookMode>();
	for (const route of AOT_ROUTES_ALL) {
		if (!wanted.has(route.popfile)) {
			continue;
		}
		modes.add(route.side === "attack" ? "invasion" : "aot-defend");
		if (isExpeditionAotMap(route.mapId)) {
			modes.add("expeditions");
		}
	}
	return BOOK_MODES.flatMap((mode) => (modes.has(mode.id) ? [mode.id] : []));
}

/** The modes a robot walks in, from its stock and its AOT sightings. */
export function robotModesOf(
	stock: readonly MvmRobotSighting[],
	aot: readonly MvmRobotSighting[]
): BookMode[] {
	const modes = new Set<BookMode>([
		...(stock.length > 0 ? STOCK_MODES : []),
		...aotModesOf(aot.map((sighting) => sighting.missionId)),
	]);
	return BOOK_MODES.flatMap((mode) => (modes.has(mode.id) ? [mode.id] : []));
}
