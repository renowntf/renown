import {
	STEAM_REQUIRED,
	STEAM_REQUIRED_STATUS,
	type SteamFeature,
	steamRequiredBody,
} from "@renown/game-data";
import { Effect } from "effect";

import { ApiError } from "./errors";
import { findSteamIdForUser } from "./steam-account";

// The one answer for a signed-in account without Steam on a route that needs
// it: 409 `{ code: "STEAM_REQUIRED", feature, error }` (game-data
// steam-required.ts). Guests still get each route's own 401 first.

const STEAM_64 = /^[0-9]{17}$/;

/** Fails with the Steam-required answer for `feature`. */
export function steamRequired(
	feature: SteamFeature,
	headers?: Record<string, string>
): Effect.Effect<never, ApiError> {
	const body = steamRequiredBody(feature);
	return Effect.fail(
		new ApiError({
			code: STEAM_REQUIRED,
			feature,
			headers,
			message: body.error,
			status: STEAM_REQUIRED_STATUS,
		})
	);
}

/**
 * The Steam ID linked to the signed-in account `userId`, or the
 * Steam-required answer for `feature`. `steam64` also refuses an ID that is
 * not a 64-bit Steam ID (routes that hand it to Steam or a game server).
 */
export const requireSteamId = Effect.fnUntraced(function* (
	userId: string,
	feature: SteamFeature,
	headers?: Record<string, string>,
	options: { steam64?: boolean } = {}
) {
	const steamId = yield* findSteamIdForUser(userId);
	if (!steamId || (options.steam64 && !STEAM_64.test(steamId))) {
		return yield* steamRequired(feature, headers);
	}
	return steamId;
});
