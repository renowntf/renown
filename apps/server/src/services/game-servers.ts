import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@renown/env/server";
import { currentServerId } from "@renown/game-data";
import { Context, Layer } from "effect";

function digest(value: string): Buffer {
	return createHash("sha256").update(value).digest();
}

/**
 * Which TF2 game servers may call the sync endpoints: one shared bearer token
 * and an allow-list of server IDs, both from the environment. While the token
 * is being changed, a second one counts too (infra/dokploy/README.md,
 * "Changing the sync token").
 */
export class GameServers extends Context.Service<
	GameServers,
	{
		/** True when the `Authorization` header holds a sync token. */
		authorizes(authorization: string | undefined): boolean;
		/** True when the server ID is on the allow-list, under its current
		 *  or its old id (a renamed server, #222). */
		isKnown(serverId: string): boolean;
		/** Every server ID on the allow-list, by current id, sorted. */
		ids(): readonly string[];
	}
>()("renown/server/GameServers") {
	static readonly layer = Layer.sync(GameServers, () => {
		const serverIds = new Set(
			[
				env.RENOWN_SYNC_SERVER_ID,
				...(env.RENOWN_SYNC_SERVER_IDS?.split(",") ?? []),
			].flatMap((entry) => {
				const trimmed = entry?.trim();
				return trimmed ? [currentServerId(trimmed)] : [];
			})
		);
		const accepted =
			serverIds.size > 0
				? [env.RENOWN_SYNC_TOKEN, env.RENOWN_SYNC_TOKEN_PREVIOUS].flatMap(
						(token) => (token ? [digest(`Bearer ${token}`)] : [])
					)
				: [];
		return GameServers.of({
			// Both sides are hashed first and every token is compared, so the
			// check takes the same time for every header and leaks nothing
			// about the tokens.
			authorizes: (authorization) => {
				if (authorization === undefined) {
					return false;
				}
				const given = digest(authorization);
				return (
					accepted.filter((token) => timingSafeEqual(given, token)).length > 0
				);
			},
			ids: () => [...serverIds].sort(),
			isKnown: (serverId) => serverIds.has(currentServerId(serverId)),
		});
	});
}
