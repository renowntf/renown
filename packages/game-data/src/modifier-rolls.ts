// Which modifiers each playlist can roll, and how often: the list the mission
// picker's Modifiers sheet shows. Read from the same pools the windows roll
// from (playlist-pools.ts, objective-playlists.ts), so it changes with them.

import {
	BOT_MULTIPLIER_FAMILY,
	botMultiplierId,
	botMultiplierLevelsFor,
	offeredPoolEntries,
} from "./bot-multiplier";
import { MODIFIERS } from "./modifiers";
import {
	botMultiplierRoll,
	type ObjectivePlaylistId,
	objectiveModifiers,
} from "./objective-playlists";
import type { PlaylistId } from "./playlist-ids";
import {
	BLITZ_MODIFIER_POOL,
	ELITE_MODIFIER_POOL,
	EXPEDITIONS_MODIFIER_POOL,
	MISSIONS_WEEKEND_POOL,
	type ModifierPoolEntry,
} from "./playlist-pools";
import type { ModifierDefinition, ModifierId } from "./playlist-types";

/** One way a playlist can roll a modifier. */
export interface ModifierRoll {
	playlistId: PlaylistId;
	/** When it can come up, as a player reads it: "Every other day, 1 of 3". */
	when: string;
}

/** A modifier and every playlist that can roll it. */
export interface PossibleModifier {
	modifier: ModifierDefinition;
	rolls: readonly ModifierRoll[];
}

interface PoolRule {
	/** How many the window picks from the pool. */
	count: number;
	playlistId: PlaylistId;
	pool: readonly ModifierPoolEntry[];
	when: string;
}

/** The objective playlists take turns by day rather than drawing from a pool:
 * one rule per modifier, every day when both days carry it. */
function objectiveRules(id: ObjectivePlaylistId): PoolRule[] {
	const even = objectiveModifiers(id, 0);
	const odd = objectiveModifiers(id, 1);
	return [...new Set([...even, ...odd])].map((entry) => ({
		count: 1,
		playlistId: id,
		pool: [entry],
		when:
			even.includes(entry) && odd.includes(entry)
				? "Every day"
				: "Every other day",
	}));
}

const RULES: readonly PoolRule[] = [
	{
		count: 1,
		playlistId: "missions",
		pool: MISSIONS_WEEKEND_POOL,
		when: "Saturdays and Sundays",
	},
	{
		count: 1,
		playlistId: "expeditions",
		pool: EXPEDITIONS_MODIFIER_POOL,
		when: "Every other day",
	},
	{
		count: 1,
		playlistId: "blitz",
		pool: BLITZ_MODIFIER_POOL,
		when: "Every 2 hours",
	},
	{ count: 2, playlistId: "elite", pool: ELITE_MODIFIER_POOL, when: "Weekly" },
	{
		count: 1,
		playlistId: "elite",
		pool: ["big_squad"],
		when: "Every other week",
	},
	...objectiveRules("raid"),
	...objectiveRules("escort"),
	...objectiveRules("civilian"),
	...objectiveRules("fort"),
];

/** The modifiers one pool entry can become: itself, or every level of the Bot
 * Multiplier this playlist rolls. Elite Ops rolls the high ones in its Big Squad
 * weeks. The levels are the built-in ones, not an admin's. */
function entryIds(
	entry: ModifierPoolEntry,
	playlistId: PlaylistId
): readonly ModifierId[] {
	if (entry !== BOT_MULTIPLIER_FAMILY) {
		return [entry];
	}
	const { playlist } = botMultiplierRoll(playlistId, "");
	return botMultiplierLevelsFor(playlist, playlist === "elite").map(
		botMultiplierId
	);
}

/**
 * Every modifier a playlist in `playlistIds` can roll, in the order of
 * MODIFIERS, each with the playlists that roll it. A modifier no listed
 * playlist rolls is left out, so the list matches the board that shows it.
 */
export function possibleModifiers(
	playlistIds: readonly PlaylistId[]
): readonly PossibleModifier[] {
	const shown = new Set(playlistIds);
	const rolls = new Map<ModifierId, ModifierRoll[]>();
	for (const rule of RULES) {
		if (!shown.has(rule.playlistId)) {
			continue;
		}
		const entries = [...new Set(offeredPoolEntries(rule.pool))];
		const odds =
			entries.length > rule.count ? `, ${rule.count} of ${entries.length}` : "";
		const ids = entries.flatMap((entry) => entryIds(entry, rule.playlistId));
		for (const id of ids) {
			const list = rolls.get(id) ?? [];
			list.push({ playlistId: rule.playlistId, when: `${rule.when}${odds}` });
			rolls.set(id, list);
		}
	}
	return MODIFIERS.flatMap((modifier) => {
		const list = rolls.get(modifier.id);
		return list ? [{ modifier, rolls: list }] : [];
	});
}
