import { randomInt } from "node:crypto";

import {
	SECRET_HEADER,
	SECRET_PAIR,
	SECRET_PARAM,
	URL_LOGIN,
} from "./secret-patterns";

// What a trace event is (trace-store.ts keeps them for 30 days) and the
// rules every one passes before it is stored: ids a player can read out,
// Steam ids in one form, and a scrubber that drops secrets and personal
// details. Nothing that reaches the trace store skips `scrub`.

/** Where an event came from. */
export type TraceKind = "api" | "game" | "report" | "sm-log" | "web";
export type TraceLevel = "error" | "info" | "warn";

/** One stored event. Only `at`, `kind` and `level` are always there. */
export interface TraceEvent {
	at: Date;
	breadcrumbs?: TraceCrumb[];
	build?: { commit?: string; version?: string };
	client?: Record<string, string>;
	/** Other fields the source sent, scrubbed. */
	data?: Record<string, unknown>;
	durationMs?: number;
	errorId?: string;
	/** What happened: "request", "match_start", "wave_end", "reward"... */
	event?: string;
	kind: TraceKind;
	level: TraceLevel;
	map?: string;
	matchId?: string;
	message?: string;
	method?: string;
	path?: string;
	reportId?: string;
	requestId?: string;
	/** Request ids an error or a report names (the page's last calls). */
	requestIds?: string[];
	serverId?: string;
	source: string;
	stack?: string;
	status?: number;
	steamId?: string;
	userId?: string;
}

export interface TraceCrumb {
	at: number;
	text: string;
	type: string;
}

// No 0/O, 1/I/L: an id read out over voice chat or typed from a screenshot.
const ID_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const ID_LENGTH = 8;

/** A fresh id with a one-letter prefix: "R-7KQ2M9XD". */
export function newTraceId(prefix: "E" | "M" | "R"): string {
	let id = "";
	for (let index = 0; index < ID_LENGTH; index++) {
		id += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
	}
	return `${prefix}-${id}`;
}

export const ERROR_ID = /^E-[2-9A-Z]{8}$/;
export const REPORT_ID = /^R-[2-9A-Z]{8}$/;
/** A match: the run id the game server gives each run, map and start time. */
export const MATCH_ID = /^[a-z0-9_]{2,48}-\d{9,11}$/;
/** A request id: evlog's UUIDs, or the short ids a client may send. */
export const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

const STEAM64_BASE = 76_561_197_960_265_728n;

/**
 * A Steam id in any form staff paste (76561198..., STEAM_0:1:23,
 * [U:1:46]) as its 64-bit text, or null.
 */
export function steamId64(input: string): string | null {
	const text = input.trim();
	if (/^76561(?:19|20)\d{10}$/.test(text)) {
		return text;
	}
	const legacy = /^STEAM_[0-5]:([01]):(\d{1,10})$/.exec(text);
	if (legacy?.[1] && legacy[2]) {
		return String(STEAM64_BASE + BigInt(legacy[2]) * 2n + BigInt(legacy[1]));
	}
	const modern = /^\[?U:1:(\d{1,10})\]?$/.exec(text);
	if (modern?.[1]) {
		return String(STEAM64_BASE + BigInt(modern[1]));
	}
	return null;
}

/** What a search box text is: the kind of id and its value. */
export type TraceQuery =
	| { type: "error" | "match" | "report" | "request"; value: string }
	| { type: "steam"; value: string };

export function classifyQuery(input: string): TraceQuery | null {
	const text = input.trim();
	const steam = steamId64(text);
	if (steam) {
		return { type: "steam", value: steam };
	}
	const upper = text.toUpperCase();
	if (ERROR_ID.test(upper)) {
		return { type: "error", value: upper };
	}
	if (REPORT_ID.test(upper)) {
		return { type: "report", value: upper };
	}
	const lower = text.toLowerCase();
	if (MATCH_ID.test(lower)) {
		return { type: "match", value: lower };
	}
	return REQUEST_ID.test(text) ? { type: "request", value: text } : null;
}

// Keys whose values are never stored, at any depth.
const SECRET_KEY =
	/pass(word|wd)?|secret|token|api[-_]?key|^key$|private[-_]?key|authori[sz]ation|cookie|ticket|^session|credential|signature|^email$|^ip$|address/i;
const BEARER = /\b([Bb]earer|BEARER|Basic)\s+[A-Za-z0-9._~+/-]+=*/g;
const JWT = /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g;

/** Text with secrets, emails and addresses replaced, cut to `max`. */
export function scrubText(text: string, max = 1000): string {
	const clean = text
		.replace(SECRET_HEADER, "$1[redacted]")
		.replace(URL_LOGIN, "$1[redacted]@")
		.replace(BEARER, "$1 [redacted]")
		.replace(JWT, "[redacted]")
		.replace(SECRET_PAIR, "$1[redacted]")
		.replace(SECRET_PARAM, "$1[redacted]")
		.replace(EMAIL, "[email]")
		.replace(IPV4, "[ip]");
	return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

const MAX_DEPTH = 4;
const MAX_KEYS = 40;
const MAX_ITEMS = 40;

/**
 * A copy of `value` fit to store: secret keys dropped, strings scrubbed and
 * cut, depth, keys and items capped. Functions and symbols are dropped.
 */
export function scrub(value: unknown, depth = 0): unknown {
	if (typeof value === "string") {
		return scrubText(value, 500);
	}
	if (
		value === null ||
		typeof value === "number" ||
		typeof value === "boolean"
	) {
		return value;
	}
	if (value instanceof Date) {
		return value;
	}
	if (depth >= MAX_DEPTH) {
		return;
	}
	if (Array.isArray(value)) {
		return value.slice(0, MAX_ITEMS).map((item) => scrub(item, depth + 1));
	}
	if (typeof value === "object") {
		const out: Record<string, unknown> = {};
		for (const [key, entry] of Object.entries(value).slice(0, MAX_KEYS)) {
			if (SECRET_KEY.test(key) || key.startsWith("$") || key.includes(".")) {
				continue;
			}
			const clean = scrub(entry, depth + 1);
			if (clean !== undefined) {
				out[key] = clean;
			}
		}
		return out;
	}
}

/** A user agent as "Browser · OS · device", without the version noise. */
export function describeAgent(agent: string): Record<string, string> {
	const os = /Windows NT/.test(agent)
		? "Windows"
		: /iPhone|iPad|iPod/.test(agent)
			? "iOS"
			: /Android/.test(agent)
				? "Android"
				: /Mac OS X/.test(agent)
					? "macOS"
					: /CrOS/.test(agent)
						? "ChromeOS"
						: /Linux/.test(agent)
							? "Linux"
							: "Other";
	const browser = /Valve Steam|Steam/.test(agent)
		? "Steam overlay"
		: /Edg\//.test(agent)
			? "Edge"
			: /OPR\//.test(agent)
				? "Opera"
				: /Firefox\//.test(agent)
					? "Firefox"
					: /Chrome\//.test(agent)
						? "Chrome"
						: /Safari\//.test(agent)
							? "Safari"
							: "Other";
	const device = /iPad|Tablet/.test(agent)
		? "tablet"
		: /Mobi|iPhone|Android/.test(agent)
			? "phone"
			: "desktop";
	return { browser, device, os };
}
