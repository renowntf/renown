// The places of the squad lineup (squad-lineup.tsx) and what stands on each:
// a merc in their class, or an open slot. No markup and no three.js here, so
// it can be tested on its own (lineup-columns.test.ts).

import type { TfClassId } from "@renown/game-data";

import { tfClassOf } from "../tf-class";
import type { LineupMerc, LineupOpenSlot } from "./lineup-types";

/** The class a merc with no class stands in: the classes the squad still
 * lacks, in the order an MvM team usually fills them. */
export const FILL_ORDER: readonly TfClassId[] = [
	"soldier",
	"medic",
	"heavy",
	"demoman",
	"engineer",
	"scout",
	"pyro",
	"sniper",
	"spy",
];

export type Column =
	| {
			kind: "merc";
			merc: LineupMerc;
			/** The merc's class, or null when it is not known. Only this one
			 * is ever named (tag, plate, screen readers). */
			classId: TfClassId | null;
			/** The class whose model it stands as: its own, or for a merc with
			 * no class yet the one the squad lacks most (FILL_ORDER). The
			 * model shows in full colour, the class's red outline only where
			 * the model cannot be drawn. */
			shape: TfClassId;
	  }
	| { kind: "open"; slot: LineupOpenSlot };

/**
 * The lineup's places in squad order: the mercs, each with the class it
 * stands as, then the open ones.
 */
export function lineupColumns(
	mercs: readonly LineupMerc[],
	open: readonly LineupOpenSlot[],
	max: number
): readonly Column[] {
	const people = mercs.slice(0, max);
	const slots = open.slice(0, Math.max(0, max - people.length));
	const present = new Set(
		people.map((merc) => tfClassOf(merc.classId)).filter(Boolean)
	);
	const lacking = FILL_ORDER.filter((classId) => !present.has(classId));
	const pool = lacking.length > 0 ? lacking : FILL_ORDER;
	let next = 0;
	const filler = () => {
		const classId = pool[next % pool.length] as TfClassId;
		next += 1;
		return classId;
	};
	const list: Column[] = people.map((merc) => {
		const classId = tfClassOf(merc.classId);
		return {
			classId,
			kind: "merc",
			merc,
			shape: classId ?? filler(),
		};
	});
	for (const slot of slots) {
		list.push({ kind: "open", slot });
	}
	return list;
}

export function columnKey(column: Column): string {
	return column.kind === "open" ? column.slot.key : column.merc.key;
}
