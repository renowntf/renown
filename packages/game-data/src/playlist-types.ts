// ---------------------------------------------------------------------------
// Playlists
//
// A playlist is what a player picks on the Play screen and what a game server
// runs. Each one has its own rotation window (weekly, daily or a short slot),
// a list of maps for the current window, optional modifiers, and the rules the
// SourceMod plugin applies. The web portal, the API and the plugin all read
// the schedule from these functions, so the three never disagree.
// ---------------------------------------------------------------------------
//
// The shapes are here; the playlists in playlists.ts, the modifiers in
// modifiers.ts, the windows in playlist-window.ts and the answers in
// playlist-state.ts.

import type { AotSide } from "./aot-routes";
import type { BotMultiplierId } from "./bot-multiplier";
import type { PlaylistId, PlaylistObjective } from "./playlist-ids";

export type PlaylistCadence = "weekly" | "daily" | "slot";
export type ModifierId =
	| "glass_cannon"
	| "elite_surge"
	| "low_gravity"
	| "bloodlust"
	| "hardcore"
	| "double_xp"
	| "x10"
	| "big_squad"
	| "haunted"
	| "no_respawn"
	| "field_respawn"
	| "spell_drops"
	| "wild_magic"
	| "crits_only"
	| "instant_respawn"
	| "fog"
	| "big_and_tiny"
	| "class_wars"
	| "fast_hands"
	| "randomizer"
	| "grappling_hooks"
	| "mannpower"
	| "odd_jobs"
	| BotMultiplierId;

export interface ModifierDefinition {
	description: string;
	id: ModifierId;
	label: string;
	short: string;
}

export interface PlaylistDefinition {
	accent:
		| "red"
		| "blue"
		| "gold"
		| "green"
		| "orange"
		| "purple"
		| "cyan"
		| "haunted";
	cadence: PlaylistCadence;
	cadenceLabel: string;
	description: string;
	/**
	 * A public server anyone joins at any time, like a normal TF2 server
	 * (free-for-all Expeditions): its team is every merc it takes, no Big
	 * Squad sizes, no ready check, no mission picked.
	 */
	dropIn?: boolean;
	durationLabel: string;
	id: PlaylistId;
	label: string;
	maxPlayers: number;
	minPlayers: number;
	mode: "rift" | "expedition";
	/** The timed team objective on top of the mode (objective-playlists.ts). */
	objective: PlaylistObjective;
	rules: readonly string[];
	slotHours: number;
	tagline: string;
	/**
	 * What this playlist does that normal Mann vs. Machine does not, in a few
	 * short lines for players who know stock MvM. Only what the game does now.
	 */
	versusStock: readonly string[];
	xpMultiplier: number;
}

export interface PlaylistEntry {
	aotRouteId: string | null;
	/** The side the mercs play on an AOT mission, fixed for the whole
	 * mission (aot-routes.ts); null for any other mission. */
	aotSide: AotSide | null;
	contractId: string | null;
	difficulty: string | null;
	id: string;
	mapId: string;
	mapLabel: string;
	mode: "rift" | "expedition";
	objective: PlaylistObjective;
	popfile: string | null;
	startWave: number;
	subtitle: string;
	title: string;
	waves: number | null;
	/** Set for a Steam Workshop map: the game server loads it by this id. */
	workshopId: string | null;
	/** The window's Bot Multiplier at the level this mission runs it, after
	 * stepping down to fit its biggest wave (bot-multiplier.ts). Absent or
	 * null: no Bot Multiplier on this mission. */
	botMultiplier?: BotMultiplierId | null;
}

export interface PlaylistWindow {
	endsAt: string;
	entries: readonly PlaylistEntry[];
	key: string;
	modifiers: readonly ModifierId[];
	startsAt: string;
}

export interface PlaylistState {
	current: PlaylistWindow;
	next: PlaylistWindow;
	playlist: PlaylistDefinition;
}

/** What a game server should load next for its playlist. */
export interface PlaylistNextMap {
	entry: PlaylistEntry;
	modifiers: readonly ModifierId[];
	mode: "rift" | "expedition";
	objective: PlaylistObjective;
	playlistId: PlaylistId;
	windowEndsAt: string;
	xpMultiplier: number;
}
