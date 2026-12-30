import { Effect } from "effect";

import { type AppServices, runtime } from "./http";
import { inFlight } from "./lib/in-flight";

/**
 * A public read that requests with the same question at the same moment wait
 * for together. Nothing is kept: a request after the answer, or after a
 * failure, reads again. Only for an answer that is the same for everyone.
 */
export function sharedRead<Q, A, E>(
	read: (query: Q) => Effect.Effect<A, E, AppServices>
): (query: Q) => Effect.Effect<A, E> {
	const running = inFlight<Effect.Effect<A, E>>();
	return (query) =>
		Effect.flatten(
			Effect.promise(() =>
				running.share(JSON.stringify(query), () =>
					// A refusal is an answer too: every request that waited gets it.
					runtime.runPromise(
						read(query).pipe(
							Effect.match({
								onFailure: (error): Effect.Effect<A, E> => Effect.fail(error),
								onSuccess: (answer): Effect.Effect<A, E> =>
									Effect.succeed(answer),
							})
						)
					)
				)
			)
		);
}
