import type { ChatRole } from "@renown/game-data";
import { Effect } from "effect";

import { type AppContext, refuse, requireAdmin } from "../http";
import { Auth } from "../services/auth";

// Who moderates the global chat (game-data chat-moderation.ts): an account
// whose role is `admin`, as everywhere else on the API. The role is read
// from the session on every request, never from the browser.

/** The admin behind an action, as the log keeps it. */
export interface ChatStaff {
	id: string;
	name: string;
	role: ChatRole;
}

/** The chat role of a session's account: `admin`, or null for everyone else. */
export function chatRoleOf(session: { user: unknown } | null): ChatRole | null {
	const role = (session?.user as { role?: unknown } | undefined)?.role;
	return role === "admin" ? "admin" : null;
}

/**
 * The admin behind a moderation request. `requireAdmin` (http.ts) runs
 * before anything else, so a guest and a signed-in merc both get its 403.
 */
export const requireChatStaff = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireAdmin(c);
	const auth = yield* Auth;
	const session = yield* auth.session(c.req.raw.headers);
	if (!session) {
		return yield* refuse(403, "Admin role required");
	}
	return {
		id: session.user.id,
		name: typeof session.user.name === "string" ? session.user.name : "",
		role: "admin",
	} satisfies ChatStaff;
});
