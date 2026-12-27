// One window of a playlist: its entries, modifiers and key, each playlist
// picking in its own way. Used by playlist-state.ts, not part of the public
// API.

import type { RenownAdminConfig } from "./admin-config";
import {
	botMultiplierSettings,
	fitBotMultiplierId,
	resolveBotMultiplierFamily,
} from "./bot-multiplier";
import { gauntletWeeklyPicks } from "./gauntlet-playlist";
import { invasionRoutes } from "./invasion-playlist";
import { HOUR_MS, isoDay, isWeekendDay, WEEK_MS } from "./lib/calendar";
import {
	dayIndex,
	ROTATION_RESET_HOUR_UTC,
	weekKey,
	weeklyIndex,
} from "./lib/rotation-calendar";
import {
	botMultiplierRoll,
	isObjectivePlaylistId,
	type ObjectivePlaylistId,
	objectiveMissions,
	objectiveModifiers,
} from "./objective-playlists";
import {
	expeditionCandidates,
	expeditionPool,
	playlistEntry,
} from "./playlist-entries";
import { playlistOverrideKey } from "./playlist-overrides";
import {
	BLITZ_MODIFIER_POOL,
	ELITE_MODIFIER_POOL,
	EXPEDITIONS_MODIFIER_POOL,
	MISSIONS_WEEKEND_POOL,
	type ModifierPoolEntry,
	pickModifiers,
} from "./playlist-pools";
import { BLITZ_SLOT_MAPS, ELITE_WEEKLY_MISSIONS } from "./playlist-sizes";
import type {
	PlaylistDefinition,
	PlaylistEntry,
	PlaylistWindow,
} from "./playlist-types";
import {
	playlistPickDate,
	playlistWindowBounds,
} from "./playlist-window-bounds";
import {
	createDailyRotationFromCandidate,
	createWeeklyRotationFromCandidate,
} from "./rotation-builders";
import {
	candidateFacts,
	configuredAttackRoutes,
	configuredRotationCandidates,
	pickDistinctCandidates,
	type RotationCandidate,
	rotationCandidateMapId,
	weeklyMissionCount,
} from "./rotation-candidates";

/** What a window needs to pick its entries. */
interface WindowContext {
	candidates: readonly RotationCandidate[];
	config: RenownAdminConfig;
	/** The time asked about, which can be later than the window's start. */
	date: Date;
	playlist: PlaylistDefinition;
	/** The date the window picks with (playlistPickDate): its start, or for a
	 * daily window the UTC day it ends on. */
	startsAt: Date;
}

/** A window's picks before the Bot Multiplier is rolled. */
interface WindowPicks {
	entries: readonly PlaylistEntry[];
	key: string;
	modifiers: readonly ModifierPoolEntry[];
}

function missionsPicks({
	candidates,
	config,
	date,
	startsAt,
}: WindowContext): WindowPicks {
	const count = weeklyMissionCount(config.operation);
	const entries = pickDistinctCandidates(
		candidates,
		weeklyIndex(startsAt),
		count
	).map((candidate, index) =>
		playlistEntry(
			"missions",
			candidate,
			"rift",
			createWeeklyRotationFromCandidate(
				candidate,
				startsAt,
				index,
				config,
				count
			).mission.id,
			1
		)
	);
	const modifiers = isWeekendDay(date, ROTATION_RESET_HOUR_UTC)
		? pickModifiers(MISSIONS_WEEKEND_POOL, weeklyIndex(startsAt), 1)
		: [];
	return { entries, key: weekKey(startsAt), modifiers };
}

function expeditionsPicks({
	candidates,
	config,
	startsAt,
}: WindowContext): WindowPicks {
	const entries = expeditionCandidates(candidates, startsAt, config).map(
		(candidate) =>
			playlistEntry(
				"expeditions",
				candidate,
				"expedition",
				createDailyRotationFromCandidate(
					candidate,
					startsAt,
					"expedition",
					config
				).contract.id,
				1
			)
	);
	const day = dayIndex(startsAt);
	// Every second day rolls, so the roll counts those days, not all days.
	const modifiers =
		day % 2 === 1
			? pickModifiers(EXPEDITIONS_MODIFIER_POOL, Math.floor(day / 2), 1)
			: [];
	return { entries, key: isoDay(startsAt), modifiers };
}

function blitzPicks({
	candidates,
	playlist,
	startsAt,
}: WindowContext): WindowPicks {
	const pool = candidates.filter(
		(candidate) => candidateFacts(candidate).waves >= 4
	);
	const usable = pool.length > 0 ? pool : candidates;
	const slot = Math.floor(
		startsAt.getTime() / (Math.max(1, playlist.slotHours) * HOUR_MS)
	);
	const entries = pickDistinctCandidates(usable, slot * 7, BLITZ_SLOT_MAPS).map(
		(candidate) =>
			playlistEntry(
				"blitz",
				candidate,
				"rift",
				null,
				Math.max(1, candidateFacts(candidate).waves - 2)
			)
	);
	return {
		entries,
		key: `slot-${slot}`,
		modifiers: pickModifiers(BLITZ_MODIFIER_POOL, slot, 1),
	};
}

/** Invasion: a day of Attack on Teufort Attack missions. */
function invasionPicks({ config, startsAt }: WindowContext): WindowPicks {
	const entries = invasionRoutes(
		dayIndex(startsAt),
		configuredAttackRoutes(config)
	).map((route) =>
		playlistEntry("invasion", { kind: "aot", route }, "rift", null, 1)
	);
	return { entries, key: isoDay(startsAt), modifiers: [] };
}

function gauntletPicks({
	candidates,
	config,
	startsAt,
}: WindowContext): WindowPicks {
	const key = weekKey(startsAt);
	const lastMoment = new Date(startsAt.getTime() + WEEK_MS - 1);
	const entries = gauntletWeeklyPicks(
		expeditionPool(candidates, [startsAt, lastMoment], config),
		rotationCandidateMapId,
		key
	).map((candidate) =>
		playlistEntry("gauntlet", candidate, "expedition", null, 1)
	);
	return { entries, key, modifiers: [] };
}

/** Raid and Escort: a day of missions, kept off the day's Expedition maps. */
function objectivePicks(
	{ candidates, config, startsAt }: WindowContext,
	id: ObjectivePlaylistId
): WindowPicks {
	const day = dayIndex(startsAt);
	const expeditionMapIds = new Set(
		expeditionCandidates(candidates, startsAt, config).map(
			rotationCandidateMapId
		)
	);
	const entries = objectiveMissions(id, day, config, expeditionMapIds).map(
		(mission) =>
			playlistEntry(id, { kind: "stock", mission }, "expedition", null, 1)
	);
	return {
		entries,
		key: isoDay(startsAt),
		modifiers: objectiveModifiers(id, day),
	};
}

/** Elite Ops: three hard missions and two modifiers a week, Big Squad every
 * other week. */
function elitePicks({ candidates, startsAt }: WindowContext): WindowPicks {
	const hard = candidates.filter(
		(candidate) =>
			candidate.kind === "stock" &&
			(candidate.mission.difficulty === "advanced" ||
				candidate.mission.difficulty === "expert" ||
				// Ghost Town's Caliginous Caper: one 911-robot wave.
				candidate.mission.difficulty === "nightmare")
	);
	const usable = hard.length > 0 ? hard : candidates;
	const week = weeklyIndex(startsAt);
	const entries = pickDistinctCandidates(
		usable,
		week * 3,
		ELITE_WEEKLY_MISSIONS
	).map((candidate) => playlistEntry("elite", candidate, "rift", null, 1));
	const rolled = pickModifiers(ELITE_MODIFIER_POOL, week, 2);
	return {
		entries,
		key: weekKey(startsAt),
		modifiers: week % 2 === 0 ? [...rolled, "big_squad"] : rolled,
	};
}

/** The playlists with their own picks; objective playlists and Elite Ops follow. */
const PICKS: Partial<
	Record<PlaylistDefinition["id"], (context: WindowContext) => WindowPicks>
> = {
	blitz: blitzPicks,
	expeditions: expeditionsPicks,
	gauntlet: gauntletPicks,
	invasion: invasionPicks,
	missions: missionsPicks,
};

function windowPicks(context: WindowContext): WindowPicks {
	const id = context.playlist.id;
	const picks = PICKS[id];
	if (picks) {
		return picks(context);
	}
	return isObjectivePlaylistId(id)
		? objectivePicks(context, id)
		: elitePicks(context);
}

/** The window of `playlist` that contains `date`. */
export function playlistWindowAt(
	playlist: PlaylistDefinition,
	date: Date,
	config: RenownAdminConfig
): PlaylistWindow {
	const bounds = playlistWindowBounds(playlist, date);
	const { endsAt, startsAt } = bounds;
	const picks = windowPicks({
		candidates: configuredRotationCandidates(config),
		config,
		date,
		playlist,
		startsAt: playlistPickDate(playlist, bounds),
	});
	// Staff's edit to this window (admin rotation page) replaces its picks.
	const edited =
		config.playlistOverrides?.[playlistOverrideKey(playlist.id, picks.key)]
			?.entries;
	const entries = edited && edited.length > 0 ? edited : picks.entries;
	// Big Squad comes only from a playlist's own roll (playlist-pools.ts).
	const modifiers = picks.modifiers;
	// The Bot Multiplier's level comes from the window's own seed, then
	// steps down per mission until its biggest wave fits. Attack on Teufort's
	// missions keep their own robot counts (bot_multiplier.inc).
	const bots = botMultiplierSettings(config.tunables?.botMultiplier);
	const roll = botMultiplierRoll(playlist.id, picks.key);
	const rolled = resolveBotMultiplierFamily(
		modifiers,
		roll.playlist,
		roll.seed,
		bots
	);
	return {
		endsAt: endsAt.toISOString(),
		entries: entries.map((entry) => {
			const botMultiplier = entry.aotSide
				? null
				: fitBotMultiplierId(rolled, entry.popfile, bots);
			return botMultiplier ? { ...entry, botMultiplier } : entry;
		}),
		key: picks.key,
		modifiers: rolled,
		startsAt: startsAt.toISOString(),
	};
}
