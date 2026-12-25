// Reading the chat answers on the site (chat.ts has the shapes). Anything
// malformed is dropped, never shown.

import type {
	ChatAnswer,
	ChatBadges,
	ChatLine,
	ChatMe,
	ChatMute,
	ChatPostRefusal,
	ChatReply,
	ChatSource,
} from "./chat";
import { playerNameText } from "./chat";
import { isRecord } from "./lib/numbers";
import { TF_CLASS_IDS, type TfClassId } from "./live-match";

const str = (value: unknown): string | null =>
	typeof value === "string" ? value : null;
const num = (value: unknown): number | null =>
	typeof value === "number" && Number.isFinite(value) ? value : null;
const classOf = (value: unknown): TfClassId | null =>
	(TF_CLASS_IDS as readonly unknown[]).includes(value)
		? (value as TfClassId)
		: null;

function parseBadges(value: unknown): ChatBadges | null {
	if (!isRecord(value)) {
		return null;
	}
	const inGame = isRecord(value.inGame) ? value.inGame : null;
	return {
		classId: classOf(value.classId),
		collectorLevel: num(value.collectorLevel),
		inGame:
			inGame && str(inGame.label) && str(inGame.serverId)
				? { label: String(inGame.label), serverId: String(inGame.serverId) }
				: null,
		level: num(value.level),
		role: value.role === "admin" || value.role === "mod" ? value.role : null,
		title: str(value.title),
	};
}

function parseSource(value: unknown): ChatSource {
	if (isRecord(value) && value.kind === "server" && str(value.serverId)) {
		return {
			classId: classOf(value.classId),
			kind: "server",
			label: str(value.label) ?? String(value.serverId),
			map: str(value.map) ?? "",
			serverId: String(value.serverId),
		};
	}
	return { kind: "web" };
}

function parseReply(value: unknown): ChatReply | null {
	return isRecord(value) && str(value.id) && str(value.name)
		? {
				id: String(value.id),
				name: playerNameText(value.name) ?? "Mercenary",
				quote: str(value.quote) ?? "",
			}
		: null;
}

export function parseChatLine(value: unknown): ChatLine | null {
	if (
		!(
			isRecord(value) &&
			str(value.id) &&
			str(value.text) !== null &&
			str(value.at)
		)
	) {
		return null;
	}
	const kind = value.kind === "system" ? "system" : "player";
	const author = isRecord(value.author) ? value.author : null;
	const system = isRecord(value.system) ? value.system : null;
	if (
		kind === "player" &&
		!(author && str(author.name) && str(author.steamId))
	) {
		return null;
	}
	return {
		at: String(value.at),
		author:
			kind === "player" && author
				? {
						avatar: str(author.avatar),
						name: playerNameText(author.name) ?? "Mercenary",
						steamId: String(author.steamId),
					}
				: null,
		badges: kind === "player" ? parseBadges(value.badges) : null,
		id: String(value.id),
		kind,
		mentions: Array.isArray(value.mentions)
			? value.mentions.filter(
					(entry): entry is string => typeof entry === "string"
				)
			: [],
		replyTo: parseReply(value.replyTo),
		source: parseSource(value.source),
		system:
			kind === "system" && system && str(system.event)
				? { event: String(system.event), link: str(system.link) }
				: null,
		text: String(value.text),
	};
}

export function parseChatMute(value: unknown): ChatMute | null {
	return isRecord(value) && str(value.reason) !== null
		? {
				by: playerNameText(value.by) ?? "Admin",
				reason: String(value.reason),
				until: str(value.until),
			}
		: null;
}

function parseMe(value: unknown): ChatMe | null {
	if (!isRecord(value)) {
		return null;
	}
	return {
		canPost: value.canPost === true,
		handle: str(value.handle) ?? "",
		moderator: value.moderator === true,
		mute: parseChatMute(value.mute),
		passEmotes: Array.isArray(value.passEmotes)
			? value.passEmotes.filter((name) => typeof name === "string")
			: [],
		steamId: str(value.steamId),
	};
}

export function parseChatAnswer(value: unknown): ChatAnswer | null {
	if (!(isRecord(value) && Array.isArray(value.lines))) {
		return null;
	}
	return {
		hasOlder: value.hasOlder === true,
		lines: value.lines.flatMap((line) => parseChatLine(line) ?? []),
		me: parseMe(value.me),
	};
}

/** Why a post was refused, from the error answer. */
export function parseChatRefusal(value: unknown): ChatPostRefusal {
	const error =
		isRecord(value) && str(value.error)
			? String(value.error)
			: "The line was not sent";
	if (isRecord(value) && value.reason === "muted") {
		const mute = parseChatMute(value.mute);
		if (mute) {
			return { error, mute, reason: "muted" };
		}
	}
	if (isRecord(value) && value.reason === "rate") {
		return {
			error,
			reason: "rate",
			retryAfterSeconds: num(value.retryAfterSeconds) ?? 2,
		};
	}
	const reason =
		isRecord(value) && (value.reason === "guest" || value.reason === "no-steam")
			? value.reason
			: "invalid";
	return { error, reason };
}
