import {
	CHAT_MENTIONS_MAX,
	CHAT_REPEAT_MS,
	type ChatAuthor,
	type ChatLine,
	type ChatPostRefusal,
	type ChatReply,
	type ChatRole,
	type ChatSource,
	chatHandle,
	chatMentionHandles,
	chatQuote,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { notifyDb } from "../notification-store";
import { type BadgeRules, readChatBadges } from "./chat-badges";
import { publicChatMute, readChatMute } from "./chat-moderation-store";
import { chatAddressRate, chatPostRate, takeRatePlaces } from "./chat-rate";
import {
	type ChatLook,
	findChatLine,
	findLastLineOf,
	insertChatLine,
	readChatPage,
} from "./chat-store";
import { prepareChatText } from "./chat-text";

// One merc's line into the global chat, from the site (routes/chat.ts) or a
// game server (routes/chat-game.ts): the same checks in the same order for
// both. Nothing here trusts the text: it is cleaned, masked and measured
// (chat-text.ts), and it is stored and sent as plain text.

/** Who writes the line, as the route worked it out from the session. */
export interface ChatPoster {
	/** The network address of a site post, for the address limit. */
	address: string | null;
	author: ChatAuthor;
	/** How a game server draws the writer, when it said so. */
	look?: ChatLook | undefined;
	role: ChatRole | null;
	source: ChatSource;
}

export type ChatPostResult =
	| { line: ChatLine }
	| { refusal: ChatPostRefusal; status: 400 | 403 | 429 };

/** The line a new one answers, or null when it is gone or not a merc's. */
async function replyOf(
	db: Db,
	id: string | null | undefined
): Promise<(ChatReply & { steamId: string }) | null> {
	const line = id ? await findChatLine(db, id) : null;
	return line?.author
		? {
				id: line._id,
				name: line.author.name,
				quote: chatQuote(line.text),
				steamId: line.author.steamId,
			}
		: null;
}

/**
 * The Steam IDs a line's @handles name: mercs who wrote in the chat's last
 * page, at most `CHAT_MENTIONS_MAX`, never the writer.
 */
async function mentionsOf(
	db: Db,
	text: string,
	writer: string
): Promise<string[]> {
	const handles = chatMentionHandles(text);
	if (handles.length === 0) {
		return [];
	}
	const byHandle = new Map<string, string>();
	for (const line of (await readChatPage(db, null)).lines) {
		if (line.author) {
			byHandle.set(
				chatHandle(line.author.name).toLowerCase(),
				line.author.steamId
			);
		}
	}
	const found = handles.flatMap((handle) => byHandle.get(handle) ?? []);
	return [...new Set(found)]
		.filter((steamId) => steamId !== writer)
		.slice(0, CHAT_MENTIONS_MAX);
}

function rateRefusal(seconds: number): ChatPostResult {
	return {
		refusal: {
			error: `Slow down. You can write again in ${seconds} s.`,
			reason: "rate",
			retryAfterSeconds: seconds,
		},
		status: 429,
	};
}

/**
 * Cleans the text, takes the merc's place in the rate limits, then runs
 * `write` with the clean text. The place is taken before anything is read
 * from the database, and given back when the line is refused or fails after
 * that. The global and the party chat share it, so one limit holds for both.
 */
export async function withChatTurn(
	poster: Pick<ChatPoster, "address" | "author">,
	text: string,
	now: Date,
	write: (text: string) => Promise<ChatPostResult>
): Promise<ChatPostResult> {
	const prepared = prepareChatText(text);
	if ("problem" in prepared) {
		return {
			refusal: { error: prepared.problem, reason: "invalid" },
			status: 400,
		};
	}
	const places = takeRatePlaces(
		[
			{ key: poster.author.steamId, window: chatPostRate },
			...(poster.address
				? [{ key: poster.address, window: chatAddressRate }]
				: []),
		],
		now.getTime()
	);
	if ("waitSeconds" in places) {
		return rateRefusal(places.waitSeconds);
	}
	let taken = false;
	try {
		const result = await write(prepared.text);
		taken = "line" in result;
		return result;
	} finally {
		if (!taken) {
			places.giveBack();
		}
	}
}

/** The refusal for a merc who is muted or banned from chat, else null. */
export async function muteRefusal(
	db: Db,
	steamId: string,
	now: Date
): Promise<ChatPostResult | null> {
	const mute = await readChatMute(db, steamId, now);
	if (!mute) {
		return null;
	}
	const shown = publicChatMute(mute);
	return {
		refusal: {
			error:
				shown.until === null
					? "You are banned from chat"
					: "You are muted in chat",
			mute: shown,
			reason: "muted",
		},
		status: 403,
	};
}

/** Writes a merc's line and pushes it, or says why it was not taken. */
export function postChatLine(
	db: Db,
	poster: ChatPoster,
	post: { replyTo?: string | null; text: string },
	context: BadgeRules,
	now: Date
): Promise<ChatPostResult> {
	return withChatTurn(poster, post.text, now, (text) =>
		writeChatLine(db, poster, { replyTo: post.replyTo, text }, context, now)
	);
}

/** The checks that read the database, then the line and its notices. */
async function writeChatLine(
	db: Db,
	poster: ChatPoster,
	post: { replyTo?: string | null; text: string },
	context: BadgeRules,
	now: Date
): Promise<ChatPostResult> {
	const { steamId } = poster.author;
	const at = now.getTime();
	const muted = await muteRefusal(db, steamId, now);
	if (muted) {
		return muted;
	}
	const last = await findLastLineOf(db, steamId);
	if (
		last &&
		last.text === post.text &&
		at - last.at.getTime() < CHAT_REPEAT_MS
	) {
		return {
			refusal: { error: "You just said that", reason: "invalid" },
			status: 400,
		};
	}
	const [reply, mentions, badges] = await Promise.all([
		replyOf(db, post.replyTo),
		mentionsOf(db, post.text, steamId),
		readChatBadges(
			db,
			{
				classId: poster.source.kind === "server" ? poster.source.classId : null,
				role: poster.role,
				steamId,
			},
			context,
			at
		),
	]);
	const line = await insertChatLine(
		db,
		{
			author: poster.author,
			badges,
			kind: "player",
			...(poster.look ? { look: poster.look } : {}),
			mentions,
			replyTo: reply
				? { id: reply.id, name: reply.name, quote: reply.quote }
				: null,
			source: poster.source,
			system: null,
			text: post.text,
		},
		now
	);
	// The mercs it names, and the one it answers, get a notice. `notifyDb`
	// never throws, so a notice that fails never fails the line.
	const answered = reply && reply.steamId !== steamId ? reply.steamId : null;
	for (const target of new Set([
		...(answered ? [answered] : []),
		...mentions,
	])) {
		await notifyDb(
			db,
			target,
			{
				body: `${poster.author.name}: ${chatQuote(post.text)}`,
				data: { lineId: line.id },
				dedupeKey: `chat_mention:${line.id}`,
				kind: "chat_mention",
				link: "/?chat=open",
				pushBody: "Open the global chat to read it.",
				title:
					target === answered
						? `${poster.author.name} replied to you`
						: `${poster.author.name} mentioned you`,
			},
			now
		);
	}
	return { line };
}
