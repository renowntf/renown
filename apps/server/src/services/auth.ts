import { auth } from "@renown/auth";
import { Context, Effect, Layer } from "effect";

import { oncePerRequest } from "../request-session";

export type AuthSession = NonNullable<
	Awaited<ReturnType<typeof auth.api.getSession>>
>;

/**
 * The session of a request, read once for its log and its route. A sign-in or
 * sign-out is a request of its own (/api/auth/*) that Better Auth answers, so
 * no answer here is older than the request it belongs to.
 *
 * It only reads. A sign-in is renewed by /api/auth alone, because only its
 * answer carries the new cookie: renewed here, the sign-in would live on in
 * the database while the browser's cookie ran out.
 */
export const readRequestSession = oncePerRequest(
	async (headers): Promise<AuthSession | null> =>
		await auth.api.getSession({ headers, query: { disableRefresh: true } })
);

/** Better Auth sessions, read from the cookies of a request. */
export class Auth extends Context.Service<
	Auth,
	{
		/** The signed-in session of a request, or `null` for a guest. */
		session(headers: Headers): Effect.Effect<AuthSession | null>;
	}
>()("renown/server/Auth") {
	static readonly layer = Layer.succeed(
		Auth,
		Auth.of({
			session: (headers) => Effect.promise(() => readRequestSession(headers)),
		})
	);
}
