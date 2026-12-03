// A featured bonus event: an XP multiplier on one map and mode for a while.

import type { GameModeId } from "./modes";

export interface FeaturedBonusEvent {
	description: string;
	endsAt: string;
	id: string;
	label: string;
	mapId: string;
	mode: GameModeId;
	multiplier: number;
}

export const DEFAULT_FEATURED_EVENT: FeaturedBonusEvent = {
	description: "No bonus operation is active right now.",
	endsAt: "2099-12-31T00:00:00.000Z",
	id: "no-active-event",
	label: "No active event",
	mapId: "mvm_mannworks",
	mode: "rift",
	multiplier: 1,
};
