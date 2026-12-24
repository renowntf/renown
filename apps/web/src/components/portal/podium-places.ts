// What a podium place holds, and the pure rules about it: the initials plate,
// the place's TF2 class, and which merc of a squad stands for a run.

import type { RunAfk, TfClassId } from "@renown/game-data";
import { holdsRunTime, TF_CLASS_IDS } from "@renown/game-data";
import type { ComponentType, ReactNode } from "react";

export interface PodiumPlace {
	/** The merc's Steam avatar, when the data has it. */
	avatarUrl?: string | null;
	/**
	 * The merc's TF2 class, when the board knows it: they stand on the
	 * plinth in 3D as that class. Without one the avatar stays.
	 */
	classId?: TfClassId | string | null;
	/** One short line under the name. */
	detail?: ReactNode;
	/** Opens the merc. When set the whole plate is one link. */
	href?: string;
	/** A stable key for the place. */
	key: string;
	/** What the plate says: a name, or names that link on their own. */
	name: ReactNode;
	/** The name as plain text, for the initials plate. */
	plainName: string;
	/** The merc's Steam ID: the 3D merc wears their TF2 loadout. */
	steamId?: string | null;
	unit?: string;
	/** The number the board is sorted by: points, a time, a level. */
	value: ReactNode;
	/** The signed-in merc holds this place. */
	you?: boolean;
}

/** The link a plate uses, so records links stay inside the portal. */
export type PodiumLink = ComponentType<{
	children: ReactNode;
	className?: string;
	href: string;
	label?: string;
}>;

const NAME_SPLIT = /[\s._\-|]+/;
const NOT_LETTER = /[^\p{L}\p{N}]/gu;

/** Up to two letters for a merc with no avatar. */
export function podiumInitials(name: string): string {
	const words = name
		.split(NAME_SPLIT)
		.map((word) => word.replace(NOT_LETTER, ""))
		.filter(Boolean);
	if (words.length === 0) {
		return "?";
	}
	if (words.length === 1) {
		return Array.from(words[0] ?? "")
			.slice(0, 2)
			.join("")
			.toUpperCase();
	}
	return words
		.slice(0, 2)
		.map((word) => Array.from(word)[0] ?? "")
		.join("")
		.toUpperCase();
}

/** The place's class, if it is one TF2 has. */
export function podiumClassOf(
	place: PodiumPlace | null | undefined
): TfClassId | null {
	const id = place?.classId?.trim().toLowerCase();
	return id && (TF_CLASS_IDS as readonly string[]).includes(id)
		? (id as TfClassId)
		: null;
}

/**
 * The merc a squad's place stands up on the podium (a records board, where
 * a place is a run): the first merc in from the start whose class the board
 * knows, else any merc with a class. Null when none has one.
 */
export function podiumSquadMerc(
	squad: readonly {
		afk?: RunAfk | null;
		classId?: TfClassId | null;
		fromStart?: boolean;
		steamId: string;
	}[]
): { classId: TfClassId; steamId: string } | null {
	const merc =
		squad.find(
			(member) =>
				holdsRunTime({ ...member, fromStart: member.fromStart !== false }) &&
				member.classId
		) ?? squad.find((member) => member.classId);
	return merc?.classId
		? { classId: merc.classId, steamId: merc.steamId }
		: null;
}
