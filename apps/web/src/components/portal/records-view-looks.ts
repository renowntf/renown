"use client";

import type { CardLook } from "../cosmetics/types";
import {
	lookOf,
	useCosmeticCatalog,
	usePlayerLooks,
	usePlayerPictures,
} from "../cosmetics/use-cosmetics";

/** The cosmetic looks (and Steam pictures) of a list of mercs: one
 *  batched request per list. */
export function useRowLooks(
	rows: readonly { displayName: string; steamId: string }[]
): (row: { displayName: string; steamId: string }) => CardLook {
	const ids = rows.map((row) => row.steamId);
	const looks = usePlayerLooks(ids);
	const pictures = usePlayerPictures(ids);
	const catalogAnswer = useCosmeticCatalog();
	const catalog = catalogAnswer.status === "ready" ? catalogAnswer.data : [];
	return (row) =>
		lookOf(
			{
				avatarUrl: pictures.get(row.steamId) ?? null,
				displayName: row.displayName,
				steamId: row.steamId,
			},
			looks.get(row.steamId),
			catalog
		);
}
