// The site's one reader of the API's Steam-required answer (409
// `{ code: "STEAM_REQUIRED", feature }`, game-data steam-required.ts). A
// screen that gets it shows the link-Steam panel (link-steam-panel.tsx) for
// that feature. It is a known state, not a failure: nothing asks again.

import {
	type SteamFeature as Feature,
	STEAM_REQUIRED_STATUS,
	steamRequiredFeature,
} from "@renown/game-data";

/** A feature that lives on the Steam account (game-data STEAM_FEATURES). */
export type SteamFeature = Feature;

/** The feature of an answer already read (status and parsed body), or null. */
export function steamRequiredOf(
	status: number,
	body: unknown
): SteamFeature | null {
	return steamRequiredFeature(status, body);
}

/**
 * The feature of a fetch answer, or null. Reads a copy of the body, so the
 * caller can still read the answer itself.
 */
export async function steamRequiredIn(
	response: Response
): Promise<SteamFeature | null> {
	if (response.status !== STEAM_REQUIRED_STATUS) {
		return null;
	}
	const body: unknown = await response
		.clone()
		.json()
		.catch(() => null);
	return steamRequiredFeature(response.status, body);
}
