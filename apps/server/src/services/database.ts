import * as mongo from "@renown/db";
import { Context, Effect, Layer } from "effect";
import type { Db } from "mongodb";

import { DatabaseError } from "../errors";

/**
 * The MongoDB database of the API. Every query goes through `run`, so a
 * failed call is a typed `DatabaseError` and never an unhandled rejection.
 */
export class Database extends Context.Service<
	Database,
	{
		run<A>(query: (db: Db) => Promise<A>): Effect.Effect<A, DatabaseError>;
	}
>()("renown/server/Database") {
	static readonly layer = Layer.effect(
		Database,
		Effect.gen(function* () {
			// The connection opens when `@renown/db` loads, because Better Auth
			// shares it. This layer owns its end: it closes with the runtime.
			yield* Effect.addFinalizer(() =>
				Effect.ignore(
					Effect.tryPromise({
						catch: (cause) => new DatabaseError({ cause }),
						try: () => mongo.disconnectDatabase(),
					})
				)
			);
			return Database.of({
				run: (query) =>
					Effect.tryPromise({
						catch: (cause) => new DatabaseError({ cause }),
						try: () => query(mongo.client),
					}),
			});
		})
	);
}
