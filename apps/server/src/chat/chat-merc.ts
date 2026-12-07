import {
	type ChatPostRefusal,
	type ChatRole,
	chatName,
	DEFAULT_PROFILE,
	effectiveTunables,
	STEAM_REQUIRED_STATUS,
	steamRequiredBody,
} from "@renown/game-data";
import { Effect } from "effect";

import { achievementContractRules } from "../achievement-store";
import type { AppContext } from "../http";
import { Auth } from "../services/auth";
import { steamAvatar } from "../steam-friends";
import { findSteamIdForUser, readRenownConfig } from "../store";
import type { BadgeRules } from "./chat-badges";
import { chatRoleOf } from "./chat-staff";

// Who a chat request comes from, read from the session on the server for
// every request, and the answers a refused one gets. A refusal carries a
// `reason` next to `error`, so the site can show the right state.

export const CHAT_PRIVATE = {
	"Cache-Control": "private, no-store",
	Vary: "Cookie",
} as const;
export const CHAT_UNAVAILABLE = "Chat is not available right now";

/** The signed-in account behind a chat request. */
export interface ChatMerc {
	avatar: string | null;
	name: string;
	role: ChatRole | null;
	/** Undefined for an account with no linked Steam ID: it only reads. */
	steamId: string | undefined;
	userId: string;
}

/** The signed-in account of a request, or null for a guest. */
export const chatMercOf = Effect.fnUntraced(function* (c: AppContext) {
	const auth = yield* Auth;
	const session = yield* auth.session(c.req.raw.headers);
	if (!session) {
		return null;
	}
	return {
		// Every reader's browser loads a line's picture, and an account's
		// picture is its owner's to set: only Steam's own avatar hosts go out,
		// so no other host learns who reads the chat.
		avatar: steamAvatar(session.user.image),
		name: chatName(session.user.name ?? "", DEFAULT_PROFILE.displayName),
		role: chatRoleOf(session),
		steamId: yield* findSteamIdForUser(session.user.id),
		userId: session.user.id,
	} satisfies ChatMerc;
});

/** A refused request's answer, with its reason. */
export function chatRefusal(
	c: AppContext,
	status: 400 | 401 | 403 | 409 | 429,
	refusal: ChatPostRefusal,
	headers: Record<string, string> = {}
): Response {
	return c.json(refusal, status, { ...CHAT_PRIVATE, ...headers });
}

/**
 * The merc who may write: signed in, with a linked Steam ID. Otherwise the
 * refusal to answer with.
 */
export function chatWriterOf(
	c: AppContext,
	merc: ChatMerc | null
): { merc: ChatMerc & { steamId: string } } | { refused: Response } {
	if (!merc) {
		return {
			refused: chatRefusal(c, 401, {
				error: "Sign in with Steam to chat",
				reason: "guest",
			}),
		};
	}
	const { steamId } = merc;
	if (!steamId) {
		return {
			refused: chatRefusal(c, STEAM_REQUIRED_STATUS, {
				...steamRequiredBody("chat"),
				reason: "no-steam",
			}),
		};
	}
	return { merc: { ...merc, steamId } };
}

/** Admin's rules the badges read, from the stored config. */
export const chatBadgeRules = Effect.gen(function* () {
	const config = yield* readRenownConfig;
	return {
		rules: achievementContractRules(config),
		values: effectiveTunables(config),
	} satisfies BadgeRules;
});
