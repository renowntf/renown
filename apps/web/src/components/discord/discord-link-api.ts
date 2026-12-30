"use client";

// Every call the Discord link page makes to the API, with the session cookie.
// Each answers what it read, or the refusal (lib/discord-link.ts) to show.

import { env } from "@renown/env/web";

import {
	type CurrentLink,
	DISCORD_LINK_PATH,
	DISCORD_LINK_PREVIEW_PATH,
	type LinkPreview,
	type LinkResult,
	linkRefusal,
	parseCurrentLink,
	parseLinkPreview,
} from "@/lib/discord-link";
import { OFFLINE } from "@/lib/offline";

const FAILED: LinkResult<never> = {
	ok: false,
	refusal: { kind: "failed", text: OFFLINE },
};

async function call<T>(
	path: string,
	method: "DELETE" | "GET" | "POST",
	read: (body: unknown) => T | undefined,
	body?: unknown
): Promise<LinkResult<T>> {
	try {
		const response = await fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
			cache: "no-store",
			credentials: "include",
			headers: body === undefined ? {} : { "Content-Type": "application/json" },
			method,
		});
		const answer: unknown = await response.json().catch(() => null);
		if (response.status !== 200) {
			return { ok: false, refusal: linkRefusal(response.status, answer) };
		}
		const data = read(answer);
		return data === undefined ? FAILED : { data, ok: true };
	} catch {
		return FAILED;
	}
}

/** The Discord user the signed-in Steam account is linked to, or null. */
export function readCurrentLink(): Promise<LinkResult<CurrentLink | null>> {
	return call(DISCORD_LINK_PATH, "GET", parseCurrentLink);
}

/** Who a code would link, without using it. */
export function previewLink(code: string): Promise<LinkResult<LinkPreview>> {
	return call(
		DISCORD_LINK_PREVIEW_PATH,
		"POST",
		(body) => parseLinkPreview(body) ?? undefined,
		{
			code,
		}
	);
}

/**
 * Link pressed: tells the code's Discord user which Steam account asked.
 * Nothing is linked until they say yes in Discord.
 */
export function askLink(code: string): Promise<LinkResult<LinkPreview>> {
	return call(
		DISCORD_LINK_PATH,
		"POST",
		(body) => parseLinkPreview(body) ?? undefined,
		{
			code,
		}
	);
}

/** Removes the signed-in Steam account's link. */
export function removeLink(): Promise<LinkResult<boolean>> {
	return call(DISCORD_LINK_PATH, "DELETE", (body) =>
		typeof body === "object" && body !== null && "removed" in body
			? body.removed === true
			: undefined
	);
}
