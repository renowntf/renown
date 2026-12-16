// One playlist entry from one rotation candidate, and the Expedition map
// pool. Used by playlist-window.ts, not part of the public API.

import type { RenownAdminConfig } from "./admin-config";
import { AOT_POOL_ROUTES } from "./aot-routes";
import { isExpeditionAotMap } from "./expeditions";
import { cycleItem, dayIndex } from "./lib/rotation-calendar";
import { seededRandom, shuffleWith } from "./lib/seeded";
import { findMapById } from "./maps";
import { MVM_MISSIONS } from "./mvm-missions";
import { objectiveSubtitle, playlistObjective } from "./objective-playlists";
import type { PlaylistId } from "./playlist-ids";
import type { PlaylistEntry } from "./playlist-types";
import {
	candidateFacts,
	dailyExpeditionCount,
	pickDistinctCandidates,
	type RotationCandidate,
} from "./rotation-candidates";
import { findWorkshopMap } from "./workshop";

export function playlistEntry(
	playlistId: PlaylistId,
	candidate: RotationCandidate,
	mode: "rift" | "expedition",
	contractId: string | null,
	startWave: number
): PlaylistEntry {
	const facts = candidateFacts(candidate);
	const { mapId, popfile } = facts;
	const mapLabel = findMapById(mapId)?.label ?? mapId;
	const waves = mode === "expedition" ? null : facts.waves;
	let subtitle = `${waves} ${waves === 1 ? "wave" : "waves"} · ${mapLabel}`;
	if (mode === "expedition") {
		subtitle = `Endless · ${mapLabel}`;
	} else if (startWave > 1 && waves) {
		subtitle = `Waves ${startWave}-${waves} · ${mapLabel}`;
	}
	const objective = playlistObjective(playlistId);
	subtitle = objectiveSubtitle(objective, mapLabel) ?? subtitle;
	const aotSide = candidate.kind === "aot" ? candidate.route.side : null;
	return {
		aotRouteId: candidate.kind === "aot" ? candidate.route.id : null,
		aotSide,
		contractId,
		difficulty:
			candidate.kind === "stock" ? candidate.mission.difficulty : null,
		// An Attack mission shares its popfile with the Defend one.
		id: `${playlistId}:${popfile}${aotSide === "attack" ? "+attack" : ""}`,
		mapId,
		mapLabel,
		mode,
		objective,
		popfile,
		startWave,
		subtitle,
		title: mode === "expedition" ? mapLabel : facts.title,
		waves,
		workshopId: findWorkshopMap(mapId)?.workshopId ?? null,
	};
}

/**
 * The Expedition map pool (expeditions.ts): stock MvM maps, and normal maps
 * that pass their AOT test run, with the pool's own route on a map that has
 * no route in the rotation (aot-routes.ts AOT_POOL_ROUTES). A rotation of
 * stock missions only (Admin's rotation pool "stock") gets no AOT maps.
 * Every candidate when none is in it.
 */
export function expeditionPool(
	candidates: readonly RotationCandidate[]
): readonly RotationCandidate[] {
	const withPool = candidates.some((candidate) => candidate.kind === "aot")
		? [
				...candidates,
				...AOT_POOL_ROUTES.map((route) => ({ kind: "aot" as const, route })),
			]
		: candidates;
	const pool = withPool.filter((candidate) =>
		candidate.kind === "aot"
			? isExpeditionAotMap(candidate.route.mapId)
			: MVM_MISSIONS.some((mission) => mission.id === candidate.mission.id)
	);
	return pool.length > 0 ? pool : candidates;
}

/**
 * The pool in the order the days take it: an MvM map, a normal map, an MvM
 * map, and so on, each half shuffled once so that sister maps (cp_gorge and
 * cp_gorge_event) do not follow each other. `slot` counts every pick of every
 * day, so no map comes back before its half has run out.
 */
function expeditionPick(
	stock: readonly RotationCandidate[],
	normal: readonly RotationCandidate[],
	slot: number
): RotationCandidate {
	const half = Math.floor(slot / 2);
	if (stock.length === 0 || normal.length === 0) {
		return cycleItem(stock.length > 0 ? stock : normal, slot);
	}
	return cycleItem(slot % 2 === 0 ? stock : normal, half);
}

/** The day's Expedition picks; Raid and Escort keep off their maps. With two
 * picks a day that is one MvM map and one normal map. */
export function expeditionCandidates(
	candidates: readonly RotationCandidate[],
	startsAt: Date,
	config: RenownAdminConfig
): readonly RotationCandidate[] {
	const pool = shuffleWith(
		seededRandom("expeditions"),
		expeditionPool(candidates)
	);
	const stock = pool.filter((candidate) => candidate.kind === "stock");
	const normal = pool.filter((candidate) => candidate.kind === "aot");
	const count = dailyExpeditionCount(config.operation);
	const first = dayIndex(startsAt) * count;
	const order = Array.from(
		{ length: Math.max(pool.length, count) * 2 },
		(_, index) => expeditionPick(stock, normal, first + index)
	);
	return pickDistinctCandidates(order, 0, count);
}
