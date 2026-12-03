// Gauntlet, part 3: perk picks between the game server, the API and the MOTD
// pick page. The game server opens a round of picks after a cleared wave
// (POST /api/renown/server-picks) with each merc's offer from
// rollGauntletOffer, the merc picks on /pick (run-picks.ts is the page's
// shape), and the game server reads the choices back
// (GET /api/renown/server-picks/:pickRoundId). A pick taken in game, from the
// fallback menu or on the timeout, is reported with
// POST /api/renown/server-picks/:pickRoundId/choices so the page and the
// squad strip show it too.
//
// This file holds the wire shapes and turns perk ids into what the page
// draws; the API's schemas check the shapes (apps/server pick-schema.ts).

import {
	type GauntletBuild,
	type GauntletPerk,
	gauntletPerkById,
	GAUNTLET_PERKS,
} from "./gauntlet";
import type { RunPickLine, RunPickOffer, RunPickOwned } from "./run-picks";

/** One merc of a round, as the game server posts it. */
export interface GauntletPickRoundMerc {
	steamId: string;
	name: string;
	/** TF2 class ("soldier"); "" while choosing. */
	classId: string;
	/** The perk ids rollGauntletOffer gave, in order (the first is the
	 * timeout's pick). */
	offers: readonly string[];
	/** Levels held before this pick. */
	build: GauntletBuild;
}

/** POST /api/renown/server-picks. */
export interface GauntletPickRoundRequest {
	serverId: string;
	runId: string;
	/** The map id, for the page's corner ("Gauntlet · Decoy"). */
	map: string;
	/** The wave just cleared. */
	wave: number;
	/** Which pick of the run this is, from 1. */
	round: number;
	/** Seconds the mercs have; GAUNTLET_PICK_SECONDS (gauntlet.ts) when
	 * left out. */
	seconds?: number;
	mercs: readonly GauntletPickRoundMerc[];
}

/** One merc's pick in a round, as the game server reads it back. */
export interface GauntletPickChoice {
	steamId: string;
	pickId: string;
	/** The perk id taken, or null while picking. */
	chosen: string | null;
}

/** The answer of every server-picks route. */
export interface GauntletPickRoundAnswer {
	pickRoundId: string;
	expiresAt: string;
	picks: readonly GauntletPickChoice[];
	/** Every merc has picked. */
	done: boolean;
}

/** POST /api/renown/server-picks/:pickRoundId/choices: picks taken in game. */
export interface GauntletPickChoicesRequest {
	choices: readonly { steamId: string; offerId: string }[];
}

/** The longest a round may give the mercs. */
export const GAUNTLET_PICK_MAX_SECONDS = 120;

/** The note under a perk's lines: how far it stacks. */
export function gauntletPerkNote(
	entry: Pick<GauntletPerk, "maxLevel">
): string {
	return entry.maxLevel > 1
		? `Stacks up to ${entry.maxLevel} times`
		: "Once per run";
}

/** A perk as the page offers it, with the levels the merc holds. */
export function gauntletPickOffer(
	id: string,
	stacks: number
): RunPickOffer | null {
	const entry = gauntletPerkById(id);
	if (!entry) {
		return null;
	}
	const lines: RunPickLine[] = [
		...entry.lines,
		{ kind: "note", text: gauntletPerkNote(entry) },
	];
	return {
		icon: entry.icon,
		id: entry.id,
		lines,
		name: entry.name,
		quality: entry.quality,
		stacks: Math.max(0, stacks),
	};
}

/** The merc's build as the page lists it, in catalog order. */
export function gauntletPickBuild(build: GauntletBuild): RunPickOwned[] {
	return GAUNTLET_PERKS.filter((entry) => (build[entry.id] ?? 0) > 0).map(
		(entry) => ({
			icon: entry.icon,
			id: entry.id,
			name: entry.name,
			quality: entry.quality,
			stacks: build[entry.id] ?? 1,
		})
	);
}

/** The page's corner line: "Gauntlet · Decoy". */
export function gauntletPickMission(mapLabel: string): string {
	return `Gauntlet · ${mapLabel}`;
}
