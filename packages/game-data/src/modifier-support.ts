// Which modifiers a game server is told to run. A new plugin build loads at the
// server's next map change, so for a while a server can run a plugin that has
// never heard of the newest modifiers. Every build since issue #195 names the
// modifiers it runs in its playlist request (playlist_api.inc). The ones below
// came with that build or a later one, so a server that does not name them never
// gets them.

import { BOT_MULTIPLIER_LEVELS, botMultiplierId } from "./bot-multiplier";
import type { ModifierId } from "./playlist-types";

/** Modifiers a server must name before it is told to run them. A new modifier
 * goes in here; every older one runs on every plugin build. */
export const NAMED_BY_SERVER_MODIFIERS: readonly ModifierId[] = [
	"crits_only",
	"instant_respawn",
	"fog",
	"big_and_tiny",
	"class_wars",
	"fast_hands",
	"randomizer",
	"grappling_hooks",
	"mannpower",
	"odd_jobs",
	// The Bot Multiplier (#197): a server whose plugin can not raise a mission's
	// robot counts, or has it off (renown_bot_multiplier 0), names no level.
	...BOT_MULTIPLIER_LEVELS.map(botMultiplierId),
];

/**
 * The window's modifiers this server can run. `runsCsv` is the list the server
 * sent ("glass_cannon,fog,..."), undefined from an older plugin.
 */
export function modifiersForServer(
	modifiers: readonly ModifierId[],
	runsCsv: string | undefined
): ModifierId[] {
	const runs = new Set((runsCsv ?? "").split(","));
	return modifiers.filter(
		(id) => !NAMED_BY_SERVER_MODIFIERS.includes(id) || runs.has(id)
	);
}
