// Email kit: safe strings and URLs, numbers and words.

import type { AccountEmailContext } from "../types";

// ---------- Safe strings and URLs ----------

const ESCAPES: Record<string, string> = {
	"'": "&#39;",
	'"': "&quot;",
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
};

/** Escape anything for HTML text or a double-quoted attribute. */
export function esc(value: unknown): string {
	return String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch);
}

/** The site URL without trailing slashes. A loop, not a regex: linear. */
function siteRoot(ctx: AccountEmailContext): string {
	const url = ctx.siteUrl;
	let end = url.length;
	while (end > 0 && url[end - 1] === "/") {
		end -= 1;
	}
	return url.slice(0, end);
}

/**
 * An absolute http(s) URL from a site path ("/play") or a full URL. Anything
 * else (javascript:, data:, a bare word) falls back to the site root, so a
 * bad value can never become a dangerous link.
 */
export function link(
	ctx: AccountEmailContext,
	pathOrUrl: string | null | undefined
): string {
	const value = String(pathOrUrl ?? "").trim();
	if (/^https?:\/\//i.test(value)) {
		return value;
	}
	if (value.startsWith("/") && !value.startsWith("//")) {
		return siteRoot(ctx) + value;
	}
	return siteRoot(ctx) + "/";
}

/** A site asset, by its path under public/. */
export function asset(ctx: AccountEmailContext, path: string): string {
	return siteRoot(ctx) + (path.startsWith("/") ? path : `/${path}`);
}

/** A path segment from a user value (a code, a Steam id). */
export function seg(value: string | number): string {
	return encodeURIComponent(String(value));
}

/** The host for display: "renown.tf". */
export function host(ctx: AccountEmailContext): string {
	return siteRoot(ctx).replace(/^https?:\/\//i, "");
}

// ---------- Numbers and words ----------

export function num(value: number): string {
	const rounded = Math.round(value);
	const sign = rounded < 0 ? "-" : "";
	return sign + String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function ordinal(value: number): string {
	const n = Math.round(value);
	const mod100 = n % 100;
	if (mod100 >= 11 && mod100 <= 13) {
		return `${n}th`;
	}
	switch (n % 10) {
		case 1:
			return `${n}st`;
		case 2:
			return `${n}nd`;
		case 3:
			return `${n}rd`;
		default:
			return `${n}th`;
	}
}

export function plural(count: number, one: string, many = `${one}s`): string {
	return `${num(count)} ${count === 1 ? one : many}`;
}

/** A run time from seconds: "18:42" or "1:04:09". */
export function runTime(seconds: number): string {
	const total = Math.max(0, Math.round(seconds));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const ss = String(s).padStart(2, "0");
	return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Whole Australium bars: "1 Australium bar", "12 Australium bars". */
export function bars(n: number): string {
	return plural(Math.max(0, Math.floor(n)), "Australium bar");
}

/** Dollars from cents: "$4.99". Only ever for passes and subscriptions. */
export function dollars(cents: number): string {
	const whole = Math.max(0, Math.round(cents));
	return `$${num(Math.floor(whole / 100))}.${String(whole % 100).padStart(2, "0")}`;
}

export function recipient(ctx: AccountEmailContext): string {
	const name = (ctx.recipientName ?? "").trim();
	return name.length > 0 ? name : "merc";
}

/** A lifetime in words: "1 hour", "15 minutes", "2 days". */
export function duration(minutes: number): string {
	const whole = Math.max(1, Math.round(minutes));
	if (whole % 1440 === 0) {
		return plural(whole / 1440, "day");
	}
	if (whole % 60 === 0) {
		return plural(whole / 60, "hour");
	}
	return plural(whole, "minute");
}

const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

/**
 * A moment in UTC, the same for every reader: "6 Dec 2026, 15:04 UTC".
 * Takes a Date or anything Date can parse; an unreadable value stays as is.
 */
export function whenUtc(value: Date | string | number): string {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return String(value);
	}
	const hh = String(date.getUTCHours()).padStart(2, "0");
	const mm = String(date.getUTCMinutes()).padStart(2, "0");
	return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

/**
 * An address with the mailbox mostly hidden, "p***e@example.org", for mail
 * that names an address the reader may not own.
 */
export function maskAddress(address: string): string {
	const at = address.lastIndexOf("@");
	if (at < 1) {
		return "***";
	}
	const name = address.slice(0, at);
	const domain = address.slice(at + 1);
	const shown =
		name.length <= 2
			? `${name[0]}***`
			: `${name[0]}***${name[name.length - 1]}`;
	return `${shown}@${domain}`;
}

/** The account security page as an absolute URL. */
export function securityLink(ctx: AccountEmailContext): string {
	return link(ctx, ctx.securityUrl || "/account/security");
}
