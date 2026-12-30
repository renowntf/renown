import {
	type CreatorAnswer,
	type CreatorItem,
	type CreatorsAnswer,
	findWorkshopCreator,
	WORKSHOP_CREATORS,
	WORKSHOP_MAPS,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { readBoardSummaries } from "../steam-friends";
import { readAcceptedItems } from "./submission-store";

// What the public creator pages show: the maps and missions the catalog
// credits to a Steam account (game-data workshop-creators.ts), and the items
// staff accepted from it. An item whose map has joined the catalog since is
// told once, as that map.

/** Steam answers for at most this many mercs in one call. */
const NAMES_AT_ONCE = 100;

const CATALOG_ITEMS: ReadonlySet<string> = new Set(
	WORKSHOP_MAPS.map((map) => map.workshopId)
);

const outsideCatalog = (items: readonly CreatorItem[] | undefined) =>
	(items ?? []).filter((item) => !CATALOG_ITEMS.has(item.workshopId));

/** Names and pictures from Steam; a merc it does not name is left out. */
async function facesOf(steamIds: readonly string[], now: Date) {
	const batches = Array.from(
		{ length: Math.ceil(steamIds.length / NAMES_AT_ONCE) },
		(_, index) =>
			steamIds.slice(index * NAMES_AT_ONCE, (index + 1) * NAMES_AT_ONCE)
	);
	const answers = await Promise.all(
		batches.map((batch) =>
			readBoardSummaries(batch, now.getTime()).catch(
				() => new Map<string, { displayName: string; image: string | null }>()
			)
		)
	);
	return new Map(answers.flatMap((answer) => [...answer]));
}

export async function readCreator(
	db: Db,
	steamId: string,
	now: Date
): Promise<CreatorAnswer> {
	const catalog = findWorkshopCreator(steamId);
	const items = outsideCatalog(
		(await readAcceptedItems(db, steamId)).get(steamId)
	);
	if (!catalog && items.length === 0) {
		return { creator: null };
	}
	const face = (await facesOf([steamId], now)).get(steamId);
	return {
		creator: {
			avatar: face?.image ?? null,
			items,
			maps: (catalog?.maps ?? []).map((map) => map.id),
			missions: (catalog?.missions ?? []).map((mission) => mission.popfile),
			name: face?.displayName ?? catalog?.name ?? steamId,
			steamId,
		},
	};
}

export async function readCreators(db: Db, now: Date): Promise<CreatorsAnswer> {
	const accepted = await readAcceptedItems(db);
	const catalog = new Map(
		WORKSHOP_CREATORS.map((creator) => [creator.steamId, creator])
	);
	const steamIds = [...new Set([...catalog.keys(), ...accepted.keys()])];
	const faces = await facesOf(steamIds, now);
	const creators = steamIds
		.map((steamId) => {
			const made = catalog.get(steamId);
			const face = faces.get(steamId);
			return {
				avatar: face?.image ?? null,
				items: outsideCatalog(accepted.get(steamId)).length,
				maps: made?.maps.length ?? 0,
				missions: made?.missions.length ?? 0,
				name: face?.displayName ?? made?.name ?? steamId,
				steamId,
			};
		})
		.filter((each) => each.items + each.maps + each.missions > 0)
		.sort(
			(a, b) =>
				b.maps + b.missions + b.items - (a.maps + a.missions + a.items) ||
				a.name.localeCompare(b.name, "en")
		);
	return { creators };
}
