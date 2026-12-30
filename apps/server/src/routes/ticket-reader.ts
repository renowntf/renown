import { Effect } from "effect";

import { staffOfSession } from "../admin-access";
import { discordLinkOfSteamId } from "../discord/link-store";
import {
	type AppContext,
	orUnavailable,
	refuse,
	requireSession,
} from "../http";
import { readStaffStep } from "../second-step-guard";
import { Database } from "../services/database";
import { storedUserIds } from "../steam-account";
import { findSteamIdForUser } from "../store";
import { filesOfForm, type IncomingFile } from "../tickets/ticket-files";
import type { TicketOwner } from "../tickets/ticket-reads";
import { createLimiter } from "../trace/trace-limits";

// What the player's ticket routes (routes/tickets.ts) and the support chat
// (routes/support-chat.ts) share: who reads, what they sent, and one limit
// for everything a player writes to staff.

export const NO_STORE = { "Cache-Control": "private, no-store" } as const;
export const UNAVAILABLE = "Tickets are not available right now";

/** Messages one player may send, to a ticket and in the chat together. */
const replyLimiter = createLimiter(10, 10 * 60_000);

export function clearTicketLimiters(): void {
	replyLimiter.clear();
}

/** Counts one message; a 429 answer when the player sent too many. */
export const takeReplyTurn = Effect.fnUntraced(function* (
	userId: string,
	now: number
) {
	if (!replyLimiter.allow(userId, now)) {
		yield* refuse(
			429,
			"You sent several messages just now. Try again in a few minutes.",
			NO_STORE
		);
	}
});

/** The signed-in reader: their account, its Steam id and the Discord account
 * linked to that now. Read each time, so after an unlink the reports sent from
 * Discord are not theirs to read. */
export const ownerOf = Effect.fnUntraced(function* (c: AppContext) {
	const session = yield* requireSession(c, NO_STORE);
	const steamId = yield* findSteamIdForUser(session.user.id);
	const database = yield* Database;
	const link = steamId
		? yield* database
				.run((db) => discordLinkOfSteamId(db, steamId))
				.pipe(orUnavailable(UNAVAILABLE))
		: null;
	const owner: TicketOwner = {
		discordUserId: link?._id ?? null,
		steamId: steamId ?? null,
		userIds: storedUserIds(session.user.id),
	};
	// Staff rights need their second step too, as on the admin routes.
	const isStaff =
		staffOfSession(session)?.role === "admin" &&
		(yield* readStaffStep(session, session.user.id)) === null;
	const { id: userId, name } = session.user;
	return { isStaff, name, owner, userId };
});

/** A text and files from a JSON body or a multipart form. */
export const messageBody = Effect.fnUntraced(function* (c: AppContext) {
	const type = c.req.header("content-type")?.toLowerCase() ?? "";
	if (type.startsWith("multipart/form-data")) {
		const form = yield* Effect.promise(() =>
			c.req.raw.formData().catch(() => null)
		);
		if (!form) {
			return yield* refuse(400, "Invalid form", NO_STORE);
		}
		const files = yield* Effect.promise(() => filesOfForm(form));
		return { files, id: undefined, text: form.get("text") };
	}
	const json = (yield* Effect.promise(() =>
		c.req.json().catch(() => null)
	)) as { id?: unknown; text?: unknown } | null;
	return { files: [] as IncomingFile[], id: json?.id, text: json?.text };
});
