import type { RequestLogger } from "evlog";

import { isRecord } from "../lib/stored-values";

// Whose request a log line is about: the account id, which is what the trace
// store needs (trace-drain.ts), and nothing else. The name, the email, and
// the session with its id, network address and browser stay out of the logs,
// so this does not use evlog's own identify step, which writes them.

/** Puts the account id of a signed-in request on its log line. */
export function createIdentifyUser(
	readSession: (headers: Headers) => Promise<unknown>
) {
	return async (
		log: Pick<RequestLogger, "set">,
		headers: Headers,
		path: string
	): Promise<void> => {
		// Signing in and out changes the session: there is nobody to name yet.
		if (path.startsWith("/api/auth/")) {
			return;
		}
		try {
			const session = await readSession(headers);
			const user = isRecord(session) ? session.user : null;
			const id = isRecord(user) ? user.id : null;
			if (typeof id === "string") {
				log.set({ user: { id }, userId: id });
			}
		} catch {
			// A log line without a name must not fail the request.
		}
	};
}
