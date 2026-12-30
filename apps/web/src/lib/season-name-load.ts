// Server code only. The season in force as the API serves it: Admin can
// rename or move a season, so the pages built on the server ask for it.

import { seasonLabelParts } from "@renown/game-data";

import { isRecord } from "@/lib/api-read";
import { seasonNameAt } from "@/lib/season-name";
import { readApi } from "@/lib/server-api";

/** The name out of GET /api/renown/tunables (`{ season, ... }`), or null. */
export function parseSeasonName(value: unknown): string | null {
	if (!(isRecord(value) && isRecord(value.season))) {
		return null;
	}
	const { label, number } = value.season;
	return typeof label === "string" &&
		label.trim() !== "" &&
		typeof number === "number"
		? seasonLabelParts({ label, number }).season
		: null;
}

/** The season in force; by the clock while the API cannot say. */
export async function loadSeasonName(): Promise<string> {
	return (
		(await readApi("/api/renown/tunables", parseSeasonName)) ??
		seasonNameAt(new Date())
	);
}
