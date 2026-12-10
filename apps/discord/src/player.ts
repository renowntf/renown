import type { DiscordData, Merc } from "./data";

// The `[player]` option: a Steam profile link, a SteamID64 (or the older
// STEAM_0:1:123 and [U:1:123] forms), a vanity name, a renown.tf player
// link, or a Discord mention of a linked user. Empty means the caller's own
// linked merc. Only Renown mercs are answered: an unknown Steam account is
// "not found", so the bot never shows a stranger's Steam data.

const STEAM_ID_64 = /^7656119[0-9]{10}$/;
/** SteamID64 of account 0: the base of the older forms. */
const STEAM_ID_BASE = 76561197960265728n;
const VANITY = /^[A-Za-z0-9_-]{2,32}$/;
const MENTION = /^<@!?([0-9]{15,21})>$/;

export type PlayerInput =
	| { kind: "self" }
	| { kind: "mention"; discordUserId: string }
	| { kind: "steamId"; steamId: string }
	| { kind: "vanity"; name: string }
	| { kind: "invalid" };

export type ResolvedPlayer =
	| { ok: true; merc: Merc }
	| { ok: false; message: string };

export const NOT_LINKED_SELF =
	"You have not linked a Steam account yet. Linking opens soon: until then, name a player (Steam link, SteamID64 or vanity name).";
export const NOT_LINKED_OTHER =
	"That Discord user has not linked a Steam account to Renown.";
export const NOT_FOUND =
	"No Renown merc found for that player. Check the Steam link or name.";
export const INVALID =
	"That does not look like a player. Use a Steam profile link, a SteamID64, a vanity name, or an @mention.";

function fromLegacy(text: string): string | null {
	const old = /^STEAM_[0-5]:([01]):([0-9]{1,10})$/i.exec(text);
	if (old?.[1] && old[2]) {
		return String(STEAM_ID_BASE + BigInt(old[2]) * 2n + BigInt(old[1]));
	}
	const u = /^\[U:1:([0-9]{1,10})\]$/i.exec(text);
	if (u?.[1]) {
		return String(STEAM_ID_BASE + BigInt(u[1]));
	}
	return null;
}

function fromUrl(text: string): PlayerInput | null {
	const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
	if (!URL.canParse(withScheme)) {
		return null;
	}
	const url = new URL(withScheme);
	const host = url.hostname.toLowerCase().replace(/^www\./, "");
	const parts = url.pathname.split("/").filter(Boolean);
	if (host === "steamcommunity.com") {
		if (parts[0] === "profiles" && parts[1] && STEAM_ID_64.test(parts[1])) {
			return { kind: "steamId", steamId: parts[1] };
		}
		if (parts[0] === "id" && parts[1] && VANITY.test(parts[1])) {
			return { kind: "vanity", name: parts[1] };
		}
		return { kind: "invalid" };
	}
	// A renown.tf player page: /records/player/<SteamID64>.
	const id =
		parts[0] === "records" && parts[1] === "player" ? parts[2] : undefined;
	if (id && STEAM_ID_64.test(id)) {
		return { kind: "steamId", steamId: id };
	}
	return null;
}

/** What the caller typed, read without asking anyone. */
export function parsePlayerInput(value: unknown): PlayerInput {
	const text = typeof value === "string" ? value.trim() : "";
	if (!text) {
		return { kind: "self" };
	}
	const mention = MENTION.exec(text);
	if (mention?.[1]) {
		return { discordUserId: mention[1], kind: "mention" };
	}
	if (STEAM_ID_64.test(text)) {
		return { kind: "steamId", steamId: text };
	}
	const legacy = fromLegacy(text);
	if (legacy && STEAM_ID_64.test(legacy)) {
		return { kind: "steamId", steamId: legacy };
	}
	if (text.includes("/") || text.includes(".")) {
		return fromUrl(text) ?? { kind: "invalid" };
	}
	return VANITY.test(text)
		? { kind: "vanity", name: text }
		: { kind: "invalid" };
}

/** The merc a `[player]` option names, or the line to answer instead. */
export async function resolvePlayer(
	data: DiscordData,
	value: unknown,
	callerId: string | null
): Promise<ResolvedPlayer> {
	const input = parsePlayerInput(value);
	let steamId: string | null = null;
	switch (input.kind) {
		case "invalid":
			return { message: INVALID, ok: false };
		case "self":
			steamId = callerId ? await data.linkedSteamId(callerId) : null;
			if (!steamId) {
				return { message: NOT_LINKED_SELF, ok: false };
			}
			break;
		case "mention":
			steamId = await data.linkedSteamId(input.discordUserId);
			if (!steamId) {
				return { message: NOT_LINKED_OTHER, ok: false };
			}
			break;
		case "steamId":
			steamId = input.steamId;
			break;
		case "vanity":
			steamId = await data.resolveVanity(input.name);
			break;
	}
	if (!(steamId && STEAM_ID_64.test(steamId))) {
		return { message: NOT_FOUND, ok: false };
	}
	const merc = await data.findMerc(steamId);
	return merc ? { merc, ok: true } : { message: NOT_FOUND, ok: false };
}
