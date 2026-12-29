import { Effect, Layer, ManagedRuntime } from "effect";
import type { EvlogVariables } from "evlog/hono";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";

import { ApiError, DatabaseError, type ErrorAnswer } from "./errors";
import { Auth } from "./services/auth";
import { BootstrapCache } from "./services/bootstrap-cache";
import { Database } from "./services/database";
import { Fleet } from "./services/fleet";
import { GameServers } from "./services/game-servers";
import { Parties } from "./services/party";
import { PostMatch } from "./services/post-match";
import { Queue } from "./services/queue";
import { REQUEST_ID } from "./trace/trace-model";

// The edge between Hono and Effect. Hono owns routing, middleware and the
// response. Each handler is an Effect that reads its services from one shared
// runtime and fails with a typed error.

export type AppEnv = EvlogVariables;
export type AppContext = Context<AppEnv>;
export type AppServices =
	| Auth
	| BootstrapCache
	| Database
	| Fleet
	| GameServers
	| Parties
	| PostMatch
	| Queue;

const AppLayer = Layer.mergeAll(
	Auth.layer,
	GameServers.layer,
	Layer.mergeAll(
		BootstrapCache.layer,
		// After a run: it queues through the party queue (post-match.ts).
		PostMatch.layer.pipe(
			Layer.provideMerge(
				Parties.layer.pipe(
					Layer.provideMerge(Queue.layer.pipe(Layer.provideMerge(Fleet.layer)))
				)
			)
		)
	).pipe(Layer.provideMerge(Database.layer))
);

/** Builds the services once, on the first request, and closes them on dispose. */
export const runtime = ManagedRuntime.make(AppLayer);

/** The request id of this request, as requestIdMiddleware set it. */
export function requestIdOf(c: Context): string | undefined {
	const id = c.req.header("x-request-id");
	return id && REQUEST_ID.test(id) ? id : undefined;
}

/**
 * Turns an Effect handler into a Hono handler. Each line it logs
 * (Effect.logWarning and the like) carries the request id. An `ApiError` becomes its JSON
 * answer. A `DatabaseError` no handler recovered from is a server fault, so
 * it is thrown for Hono and the request log to report as a 500.
 */
export function route(
	handler: (
		c: AppContext
	) => Effect.Effect<Response, ApiError | DatabaseError, AppServices>
): (c: AppContext) => Promise<Response> {
	return (c) =>
		runtime.runPromise(
			handler(c).pipe(
				Effect.catchTags({
					ApiError: (error) =>
						Effect.succeed(
							c.json(
								errorBody(error) satisfies ErrorAnswer,
								error.status as ContentfulStatusCode,
								error.headers
							)
						),
					DatabaseError: (error) => Effect.die(error.cause),
				}),
				Effect.annotateLogs({ requestId: requestIdOf(c) ?? "none" })
			)
		);
}

/** The JSON body of a refusal: its message, and its code and details if any. */
export function errorBody(error: ApiError): {
	action?: string;
	code?: string;
	error: string;
	feature?: string;
} {
	return {
		error: error.message,
		...(error.action === undefined ? {} : { action: error.action }),
		...(error.code === undefined ? {} : { code: error.code }),
		...(error.feature === undefined ? {} : { feature: error.feature }),
	};
}

/** Fails the handler with a JSON error answer. */
export function refuse(
	status: number,
	message: string,
	headers?: Record<string, string>
): Effect.Effect<never, ApiError> {
	return Effect.fail(new ApiError({ headers, message, status }));
}

/**
 * Answers 503 with the given message when `self` cannot finish: a database
 * call failed, or a stored document broke the code that reads it. The second
 * case is a bug, so it is logged before it becomes the same answer.
 */
export function orUnavailable(message: string) {
	return <A, E, R>(
		self: Effect.Effect<A, E, R>
	): Effect.Effect<A, ApiError | Exclude<E, DatabaseError>, R> =>
		self.pipe(
			Effect.mapError((error) =>
				error instanceof DatabaseError
					? new ApiError({ message, status: 503 })
					: (error as Exclude<E, DatabaseError>)
			),
			Effect.catchDefect((defect) =>
				Effect.logError(message, defect).pipe(
					Effect.andThen(Effect.fail(new ApiError({ message, status: 503 })))
				)
			)
		);
}

/** The signed-in session, or a 401 answer for a guest. */
export const requireSession = Effect.fnUntraced(function* (
	c: AppContext,
	headers?: Record<string, string>
) {
	const auth = yield* Auth;
	const session = yield* auth.session(c.req.raw.headers);
	if (!session) {
		return yield* refuse(401, "Authentication required", headers);
	}
	return session;
});

/**
 * A 503 answer unless the request carries the game server sync token. The
 * answer is the same for a missing configuration and a wrong token.
 */
export const requireGameServer = Effect.fnUntraced(function* (
	c: AppContext,
	message: string
) {
	const gameServers = yield* GameServers;
	if (!gameServers.authorizes(c.req.header("authorization"))) {
		return yield* refuse(503, message);
	}
	return gameServers;
});

/** A 415 answer unless the request body is declared as JSON. */
export function requireJson(
	c: AppContext,
	message: string
): Effect.Effect<void, ApiError> {
	return c.req
		.header("content-type")
		?.toLowerCase()
		.startsWith("application/json")
		? Effect.void
		: refuse(415, message);
}

/** The parsed JSON body, or `null` when it is missing or malformed. */
export function jsonBody(c: AppContext): Effect.Effect<unknown> {
	return Effect.promise(() => c.req.json().catch(() => null));
}

/** Checks untrusted input against a schema, or answers with the given error. */
export function decode<Schema extends z.ZodType>(
	schema: Schema,
	input: unknown,
	status: number,
	message: string
): Effect.Effect<z.output<Schema>, ApiError> {
	const parsed = schema.safeParse(input);
	return parsed.success ? Effect.succeed(parsed.data) : refuse(status, message);
}
