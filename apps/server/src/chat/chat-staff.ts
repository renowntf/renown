import type { ChatRole } from "@renown/game-data";
import { Effect } from "effect";

import { requireArea, staffOfSession } from "../admin-access";
import type { AppContext } from "../http";

// Who moderates the global chat (game-data chat-moderation.ts): an account
// whose role is `admin` or `mod` (game-data admin-access.ts). The role is
// read from the session on every request, never from the browser.

/** The staff member behind an action, as the log keeps it. */
export interface ChatStaff {
	id: string;
	name: string;
	role: ChatRole;
}

/** The chat role of a session's account: `admin`, `mod`, or null. */
export function chatRoleOf(session: { user: unknown } | null): ChatRole | null {
	return staffOfSession(session)?.role ?? null;
}

/**
 * The staff member behind a moderation request. A guest and a signed-in
 * merc both get the same 403.
 */
export const requireChatStaff = Effect.fnUntraced(function* (c: AppContext) {
	const staff = yield* requireArea(c, "moderation");
	return staff satisfies ChatStaff;
});
