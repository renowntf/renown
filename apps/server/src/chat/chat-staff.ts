import type { ChatRole } from "@renown/game-data";
import { Effect } from "effect";

import { type AppContext, refuse } from "../http";
import { Auth } from "../services/auth";

// Who moderates the global chat (game-data chat-moderation.ts): an account
// whose role is `admin`, as everywhere else on the API, or `mod`. The role
// is read from the session on every request, never from the browser.

/** The staff member behind an action, as the log keeps it. */
export interface ChatStaff {
	id: string;
	name: string;
	role: ChatRole;
}

/** The chat role of a session's account, or null for everyone else. */
export function chatRoleOf(session: { user: unknown } | null): ChatRole | null {
	const role = (session?.user as { role?: unknown } | undefined)?.role;
	return role === "admin" || role === "mod" ? role : null;
}

/** A 403 answer unless the signed-in account is chat staff. */
export const requireChatStaff = Effect.fnUntraced(function* (c: AppContext) {
	const auth = yield* Auth;
	const session = yield* auth.session(c.req.raw.headers);
	const role = chatRoleOf(session);
	if (!(session && role)) {
		return yield* refuse(403, "Chat staff only", {
			"Cache-Control": "private, no-store",
		});
	}
	return {
		id: session.user.id,
		name: typeof session.user.name === "string" ? session.user.name : "",
		role,
	} satisfies ChatStaff;
});
