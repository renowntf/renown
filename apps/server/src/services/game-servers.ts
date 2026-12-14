import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@renown/env/server";
import { Context, Layer } from "effect";

function digest(value: string): Buffer {
	return createHash("sha256").update(value).digest();
}

/**
 * Which TF2 game servers may call the sync endpoints: one shared bearer token
 * and an allow-list of server IDs, both from the environment.
 */
export class GameServers extends Context.Service<
	GameServers,
	{
		/** True when the `Authorization` header holds the sync token. */
		authorizes(authorization: string | undefined): boolean;
		/** True when the server ID is on the allow-list. */
		isKnown(serverId: string): boolean;
		/** Every server ID on the allow-list, sorted. */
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
				return trimmed ? [trimmed] : [];
			})
		);
		const expected =
			env.RENOWN_SYNC_TOKEN && serverIds.size > 0
				? digest(`Bearer ${env.RENOWN_SYNC_TOKEN}`)
				: undefined;
		return GameServers.of({
			// Both sides are hashed first, so the comparison takes the same
			// time for every header and leaks nothing about the token.
			authorizes: (authorization) =>
				expected !== undefined &&
				authorization !== undefined &&
				timingSafeEqual(digest(authorization), expected),
			ids: () => [...serverIds].sort(),
			isKnown: (serverId) => serverIds.has(serverId),
		});
	});
}
