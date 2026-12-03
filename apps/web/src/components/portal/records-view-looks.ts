"use client";

import type { CardLook } from "../cosmetics/types";
import {
	lookOf,
	useCosmeticCatalog,
	usePlayerLooks,
} from "../cosmetics/use-cosmetics";

/** The cosmetic looks of a list of mercs: one batched request per list. */
export function useRowLooks(
	rows: readonly { displayName: string; steamId: string }[]
): (row: { displayName: string; steamId: string }) => CardLook {
	const looks = usePlayerLooks(rows.map((row) => row.steamId));
	const catalogAnswer = useCosmeticCatalog();
	const catalog = catalogAnswer.status === "ready" ? catalogAnswer.data : [];
	return (row) =>
		lookOf(
			{ displayName: row.displayName, steamId: row.steamId },
			looks.get(row.steamId),
			catalog
		);
}
