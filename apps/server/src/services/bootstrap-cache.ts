import type { PortalBootstrap } from "@renown/game-data";
import { Context, Effect, Exit, Layer } from "effect";

import { buildPortalBootstrap } from "../store";
import { Database } from "./database";

/**
 * One shared copy of the public portal payload. A short lifetime keeps live
 * server counts fresh, and a burst of visitors waits on one build instead of
 * each running the same Mongo reads.
 */
export class BootstrapCache extends Context.Service<
	BootstrapCache,
	{
		/**
		 * Drops the cached payload after a write that must show at once: what
		 * staff save, or a server a player took. A game server's reports come
		 * in all the time, so they wait for the next copy.
		 */
		readonly invalidate: Effect.Effect<void>;
		readonly read: Effect.Effect<PortalBootstrap>;
	}
>()("renown/server/BootstrapCache") {
	static readonly layer = Layer.effect(
		BootstrapCache,
		Effect.gen(function* () {
			const database = yield* Database;
			const [read, invalidate] = yield* Effect.cachedInvalidateWithTTL(
				Effect.provideService(buildPortalBootstrap, Database, database),
				// A failed build is not kept, so the next visitor tries again.
				(exit) => (Exit.isSuccess(exit) ? "10 seconds" : 0)
			);
			return BootstrapCache.of({ invalidate, read });
		})
	);
}
