// The Map stamps chapter: one stamp per map, its missions punched along the
// edge, for Mann Co. maps, Attack on Teufort maps and Workshop maps. The maps
// come from the pools the game runs, not from a list kept here: every stock
// mission (Missions, Expeditions, Raid, Escort, the Gauntlet), every AOT
// route on both sides (Defend in Missions, Attack in Invasion), the AOT pool
// maps with a contract of their own, and every Workshop map.

import type { AotRouteDefinition, PortalSnapshot } from "@renown/game-data";
import {
	AOT_BOOK_ROUTES,
	AOT_POOL_ROUTES,
	AOT_ROUTES,
	findMapById,
	MVM_MISSIONS,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";

import { mapHeroImage, playerFacing } from "../playlist-data";
import {
	clearContractId,
	missionClears,
	stampPoints,
} from "./collector-book-helpers";
import { aotModesOf, STOCK_MODES } from "./collector-book-modes";
import type { BookChapter, BookItem } from "./collector-book-types";

/** "1 mission", "6 missions". */
function missionCount(count: number): string {
	return `${count} ${count === 1 ? "mission" : "missions"}`;
}

/** TF2's Community quality, the green of items made by the community. */
const COMMUNITY_GREEN = "#70b04a";

/** Every AOT route a stamp counts: both sides, and the pool maps whose own
 * contract shows a clear. */
const STAMP_AOT_ROUTES = AOT_BOOK_ROUTES;

/** Where a map's AOT routes are played, in words: "defend it on RED in
 * Missions, or attack it from BLU in Invasion". */
function aotWhere(routes: readonly AotRouteDefinition[]): string {
	const offered = new Set(AOT_ROUTES.map((route) => route.id));
	const pool = new Set(AOT_POOL_ROUTES.map((route) => route.id));
	const ways: string[] = [];
	if (
		routes.some((route) => offered.has(route.id) && route.side === "defend")
	) {
		ways.push("defend it on RED in Missions");
	}
	if (routes.some((route) => pool.has(route.id))) {
		ways.push("defend it on RED in Expeditions");
	}
	if (routes.some((route) => route.side === "attack")) {
		ways.push("attack it from BLU in Invasion");
	}
	return ways.join(", or ");
}

export function stampsChapter(
	snapshot: PortalSnapshot,
	authenticated: boolean
): BookChapter {
	const { contracts, isCleared } = missionClears(snapshot, authenticated);
	let number = 0;

	const stockMaps = [...new Set(MVM_MISSIONS.map((mission) => mission.mapId))];
	const stock: BookItem[] = stockMaps.map((mapId) => {
		number += 1;
		const missions = MVM_MISSIONS.filter((mission) => mission.mapId === mapId);
		const cleared = missions.filter((mission) => isCleared(mission.id)).length;
		const mapLabel = findMapById(mapId)?.label ?? playerFacing(mapId);
		const full = cleared === missions.length;
		return {
			detail: full
				? `Every mission on ${mapLabel} cleared: the stamp has its gold edge.`
				: `${missionCount(missions.length)} on this map. Each one you clear punches a hole along the edge.`,
			how: `Clear any mission on ${mapLabel}.`,
			id: `stamp-${mapId}`,
			kind: full ? "Map stamp · complete" : "Map stamp",
			label: mapLabel,
			modes: STOCK_MODES,
			number,
			owned: cleared > 0,
			points: stampPoints(full),
			progress: { goal: missions.length, value: cleared },
			progressText: `${cleared} of ${missionCount(missions.length)} cleared`,
			sound: "item-paper",
			stamp: {
				cleared,
				community: false,
				image: mapHeroImage(mapId),
				maker: null,
				mapLabel,
				missions: missions.length,
			},
			tone: full ? "var(--q-unique)" : "var(--q-normal)",
		};
	});

	// A guest's snapshot has no profile of their own.
	const made = new Set(authenticated ? snapshot.profile.madeMaps : []);
	const community: BookItem[] = WORKSHOP_MAPS.map((map) => {
		number += 1;
		const missions = WORKSHOP_MISSIONS.filter(
			(mission) => mission.mapId === map.id
		);
		const inRotation = missions.some((mission) =>
			contracts.has(clearContractId(mission.popfile))
		);
		const cleared = missions.filter((mission) =>
			isCleared(mission.popfile)
		).length;
		const maker = map.authors.length > 0 ? map.authors.join(", ") : null;
		const full = missions.length > 0 && cleared === missions.length;
		const own = made.has(map.id);
		const kind = own ? "Self-Made map stamp" : "Community map stamp";
		return {
			detail: `${maker ? `Made by ${maker} on the Steam Workshop. ` : "From the Steam Workshop. "}${own ? "You made this map, so your stamp of it is Self-Made quality." : "A community map's stamp is Community quality."}`,
			how: inRotation
				? `Clear any mission on ${map.label}.`
				: `Clear any mission on ${map.label} while it is in the contract rotation.`,
			id: `stamp-${map.id}`,
			image: map.image ?? undefined,
			kind: full ? `${kind} · complete` : kind,
			label: map.label,
			modes: ["community"],
			number,
			owned: cleared > 0,
			points: stampPoints(full),
			progress: { goal: Math.max(1, missions.length), value: cleared },
			// A stamp from an earlier rotation keeps its count.
			progressText:
				inRotation || cleared > 0
					? `${cleared} of ${missionCount(missions.length)} cleared`
					: "Not in this rotation",
			sound: "item-paper",
			stamp: {
				cleared,
				community: true,
				image: map.image ?? mapHeroImage(map.id),
				maker,
				mapLabel: map.label,
				missions: missions.length,
				own,
			},
			tone: COMMUNITY_GREEN,
		};
	});

	// TF2's own maps played as MvM. Defend and Attack load the same
	// population file, so a map's missions are its files: one counts as
	// cleared when a run of it reached every wave on either side, or one of
	// its route contracts did.
	const aotCleared = (popfile: string, routes: readonly AotRouteDefinition[]) =>
		isCleared(popfile) ||
		(authenticated &&
			snapshot.missionContracts.some(
				(contract) =>
					contract.progress >= contract.goal &&
					routes.some(
						(route) =>
							route.popfile === popfile &&
							contract.id.includes(`-aot-${route.id}-`)
					)
			));
	const aotMaps = [...new Set(STAMP_AOT_ROUTES.map((route) => route.mapId))];
	const teufort: BookItem[] = aotMaps.map((mapId) => {
		number += 1;
		const routes = STAMP_AOT_ROUTES.filter((route) => route.mapId === mapId);
		const missions = [
			...new Map(routes.map((route) => [route.popfile, route])).values(),
		];
		const cleared = missions.filter((mission) =>
			aotCleared(mission.popfile, routes)
		).length;
		const mapLabel = findMapById(mapId)?.label ?? playerFacing(mapId);
		const full = cleared === missions.length;
		return {
			detail: `${mapLabel}, one of TF2's own maps, turned into a Mann vs. Machine fight by Attack on Teufort. ${missionCount(missions.length)} on this map.`,
			how: `Clear ${missions.map((mission) => mission.label).join(" or ")} on ${mapLabel}: ${aotWhere(routes)}.`,
			id: `stamp-${mapId}`,
			kind: full
				? "Attack on Teufort stamp · complete"
				: "Attack on Teufort stamp",
			label: mapLabel,
			modes: aotModesOf(missions.map((mission) => mission.popfile)),
			number,
			owned: cleared > 0,
			points: stampPoints(full),
			progress: { goal: missions.length, value: cleared },
			progressText: `${cleared} of ${missionCount(missions.length)} cleared`,
			sound: "item-paper",
			stamp: {
				cleared,
				community: false,
				image: mapHeroImage(mapId),
				maker: null,
				mapLabel,
				missions: missions.length,
			},
			tone: full ? "var(--q-unique)" : "var(--q-normal)",
		};
	});

	return {
		blurb:
			"Clear a mission on a map and its stamp goes in here. Every mission you clear there punches one hole along the edge; clear them all and the stamp gets its gold edge. TF2's own maps played as Mann vs. Machine through Attack on Teufort have stamps too, whether you defend them in Missions or attack them in Invasion, and community maps from the Workshop have theirs in Community quality, with the maker's mark.",
		id: "stamps",
		label: "Map stamps",
		sets: [
			{ id: "stamps-stock", items: stock, title: "Mann Co. maps" },
			{ id: "stamps-aot", items: teufort, title: "Attack on Teufort" },
			{ id: "stamps-community", items: community, title: "Community maps" },
		],
	};
}
