import { auth } from "@renown/auth";
import { Context, Effect, Layer } from "effect";

export type AuthSession = NonNullable<
	Awaited<ReturnType<typeof auth.api.getSession>>
>;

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
			session: (headers) =>
				Effect.promise(() => auth.api.getSession({ headers })),
		})
	);
}
