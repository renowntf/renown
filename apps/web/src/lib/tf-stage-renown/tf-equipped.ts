// What the vendored titan.tf stage (lib/tf-stage) imports from hype's
// @hype/tf-equipped package: the class list, the teams and the item pick,
// answered from Renown's own game data. apps/web/tsconfig.json maps the
// package name to this file, so the vendored files stay as hype has them.

import { TF_CLASS_IDS, type TfClassId } from "@renown/game-data";

export const TF_CLASSES = TF_CLASS_IDS;
export type TfClass = TfClassId;

/** The teams a merc can be dressed for. */
export const TF_TEAMS = ["red", "blu"] as const;
export type TfTeam = (typeof TF_TEAMS)[number];

/** One item for the stage to put on, by TF2 definition index. */
export interface ItemPick {
	defindex: number;
	/** The paint colour, 0xRRGGBB. */
	paint?: number;
	style?: number;
}
