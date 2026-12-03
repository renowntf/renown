import { Effect } from "effect";

/**
 * Answers with a default when a read cannot finish: the database failed, or
 * a stored document broke the code that reads it.
 */
export function orDefault<B>(fallback: () => B) {
	return <A, E, R>(
		self: Effect.Effect<A, E, R>
	): Effect.Effect<A | B, never, R> =>
		self.pipe(
			Effect.orElseSucceed(fallback),
			Effect.catchDefect(() => Effect.sync(fallback))
		);
}

/**
 * Logs `message` and answers `fallback()` when `self` fails or breaks, so a
 * step that cannot finish never fails the whole answer.
 */
export function softly<B>(message: string, fallback: () => B) {
	return <A, E, R>(
		self: Effect.Effect<A, E, R>
	): Effect.Effect<A | B, never, R> =>
		self.pipe(
			Effect.tapError(() => Effect.logWarning(message)),
			orDefault(fallback)
		);
}
