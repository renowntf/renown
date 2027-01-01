"use client";

// Every call the site makes to the chat API (game-data chat.ts and
// chat-moderation.ts), in one place: the panel, the line menu and the admin
// view all go through here. Each call sends the session cookie and answers
// with the parsed result or the API's own words for why not.

import { env } from "@renown/env/web";
import {
	type ChatAnswer,
	type ChatLine,
	type ChatModAnswer,
	type ChatMuteRequest,
	type ChatPost,
	type ChatPostRefusal,
	type ChatReportRequest,
	type ChatStanding,
	type PartyChatAnswer,
	parseChatAnswer,
	parseChatLine,
	parseChatModAnswer,
	parseChatRefusal,
	parseMuteRefusal,
	parsePartyChatAnswer,
} from "@renown/game-data";

import { isRecord } from "@/lib/api-read";
import { limited } from "@/lib/request-limit";
import { noteRefusedRead, steppedFetch } from "@/lib/second-step";

export type ChatResult<T> =
	| { data: T; ok: true }
	| { error: string; ok: false; status: number };

const OFFLINE = "Could not reach Renown. Check your connection.";
const LATE = "Renown did not answer in time. Try again.";
/** The API may have taken the line all the same. */
const LATE_POST =
	"Renown did not answer in time. Check the chat before you send it again.";

/** Each request has its own time limit, so the time a merc takes to confirm
 * it is them does not count. The answer is read here in full: the limit can
 * no longer cut off one that waits for the confirm sheet. */
async function timed(input: URL, init: RequestInit): Promise<Response> {
	const response = await fetch(input, {
		...init,
		signal: limited(init.signal ?? undefined),
	});
	const text = await response.text();
	return new Response(text || null, { status: response.status });
}
const steppedTimed = (input: URL, init: RequestInit) =>
	steppedFetch(input, init, { fetchImpl: timed });

async function call(
	path: string,
	init: { body?: unknown; method?: string; signal?: AbortSignal } = {}
): Promise<{ body: unknown; status: number } | "late" | "offline"> {
	try {
		const method = init.method ?? "GET";
		// A change the API wants confirmed asks first, then goes out again.
		const send = method === "GET" ? timed : steppedTimed;
		const response = await send(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
			...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
			cache: "no-store",
			credentials: "include",
			headers:
				init.body === undefined ? {} : { "Content-Type": "application/json" },
			method,
			signal: init.signal,
		});
		const body: unknown = await response.json().catch(() => null);
		if (method === "GET") {
			noteRefusedRead(response.status, body);
		}
		return { body, status: response.status };
	} catch (error) {
		return error instanceof Error && error.name === "TimeoutError"
			? "late"
			: "offline";
	}
}

function errorOf(body: unknown, fallback: string): string {
	return isRecord(body) && typeof body.error === "string"
		? body.error
		: fallback;
}

function resultOf<T>(
	answer: Awaited<ReturnType<typeof call>>,
	parse: (body: unknown) => T | null,
	fallback: string
): ChatResult<T> {
	if (typeof answer === "string") {
		const error = answer === "late" ? LATE : OFFLINE;
		return { error, ok: false, status: 0 };
	}
	const data =
		answer.status >= 200 && answer.status < 300 ? parse(answer.body) : null;
	return data === null
		? {
				error: errorOf(answer.body, fallback),
				ok: false,
				status: answer.status,
			}
		: { data, ok: true };
}

/** Runs a call and reads its answer with `parse`. */
export async function ask<T>(
	path: string,
	init: Parameters<typeof call>[1],
	parse: (body: unknown) => T | null,
	fallback: string
): Promise<ChatResult<T>> {
	return resultOf(await call(path, init), parse, fallback);
}

/** Sends a mute or ban. One weaker than what is in force is refused with a
 * 409 and that one: `standing`. Sent again with its time as `over`, it
 * replaces it. */
export async function askOver<T, Standing>(
	path: string,
	body: unknown,
	parse: (body: unknown) => T | null,
	fallback: string,
	standingOf: (body: unknown) => Standing | null
): Promise<{ result: ChatResult<T>; standing: Standing | null }> {
	const answer = await call(path, { body, method: "POST" });
	return {
		result: resultOf(answer, parse, fallback),
		standing:
			typeof answer !== "string" && answer.status === 409
				? standingOf(answer.body)
				: null,
	};
}

/** `?at=`: the mute or ban a lift means, so a newer one stays. */
export const liftQuery = (at: string | undefined) =>
	at === undefined ? "" : `?at=${encodeURIComponent(at)}`;

const done = (body: unknown) => (isRecord(body) ? true : null);

/** The newest lines, or the page before the line `before`. */
export function readChat(
	before: string | null,
	signal?: AbortSignal
): Promise<ChatResult<ChatAnswer>> {
	const query = before ? `?before=${encodeURIComponent(before)}` : "";
	return ask(
		`/api/renown/chat${query}`,
		{ signal },
		parseChatAnswer,
		"Chat is not available right now"
	);
}

/** The party chat's newest lines, or the page before the line `before`. */
export function readPartyChat(
	before: string | null,
	signal?: AbortSignal
): Promise<ChatResult<PartyChatAnswer>> {
	const query = before ? `?before=${encodeURIComponent(before)}` : "";
	return ask(
		`/api/renown/chat/party${query}`,
		{ signal },
		parsePartyChatAnswer,
		"Party chat is not available right now"
	);
}

/** Posts a line to the party chat. A refusal says why, for the composer. */
export function postPartyChat(
	text: string
): Promise<{ line: ChatLine } | { refusal: ChatPostRefusal }> {
	return postChat({ text }, "/api/renown/chat/party");
}

/** Posts a line. A refusal says why, for the composer. */
export async function postChat(
	post: ChatPost,
	path = "/api/renown/chat"
): Promise<{ line: ChatLine } | { refusal: ChatPostRefusal }> {
	const answer = await call(path, { body: post, method: "POST" });
	if (typeof answer === "string") {
		const error = answer === "late" ? LATE_POST : OFFLINE;
		return { refusal: { error, reason: "invalid" } };
	}
	const line =
		answer.status === 201 && isRecord(answer.body)
			? parseChatLine(answer.body.line)
			: null;
	return line ? { line } : { refusal: parseChatRefusal(answer.body) };
}

export function reportChatLine(
	report: ChatReportRequest
): Promise<ChatResult<true>> {
	return ask(
		"/api/renown/chat/report",
		{ body: report, method: "POST" },
		done,
		"The report was not sent"
	);
}

// The calls below are for admins. The API checks the role on every one.

export function readChatMod(
	signal?: AbortSignal
): Promise<ChatResult<ChatModAnswer>> {
	return ask(
		"/api/renown/chat/mod",
		{ signal },
		parseChatModAnswer,
		"Could not load chat moderation"
	);
}

export function deleteChatLine(
	lineId: string,
	reason: string
): Promise<ChatResult<true>> {
	return ask(
		`/api/renown/chat/lines/${encodeURIComponent(lineId)}`,
		{ body: { reason }, method: "DELETE" },
		done,
		"The line was not deleted"
	);
}

/** Mutes for `minutes`, or bans from chat with null. Refused for a merc whose
 * mute or ban lasts longer: `standing` is that one, and a second call with
 * its time as `over` replaces it. */
export function muteChatMerc(mute: ChatMuteRequest): Promise<{
	result: ChatResult<ChatModAnswer>;
	standing: ChatStanding | null;
}> {
	return askOver(
		"/api/renown/chat/mod/mutes",
		mute,
		parseChatModAnswer,
		"The mute was not saved",
		parseMuteRefusal
	);
}

/** Lifts the mute or ban made `at`. */
export function liftChatMute(
	steamId: string,
	at: string | undefined
): Promise<ChatResult<ChatModAnswer>> {
	return ask(
		`/api/renown/chat/mod/mutes/${encodeURIComponent(steamId)}${liftQuery(at)}`,
		{ method: "DELETE" },
		parseChatModAnswer,
		"The mute was not lifted"
	);
}

export function closeChatReport(
	lineId: string
): Promise<ChatResult<ChatModAnswer>> {
	return ask(
		`/api/renown/chat/mod/reports/${encodeURIComponent(lineId)}/close`,
		{ method: "POST" },
		parseChatModAnswer,
		"The report was not closed"
	);
}
