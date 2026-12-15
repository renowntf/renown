// The Steam user record and the player's Steam name and avatar, from the
// Steam Web API when a key is set, else from the public community profile.

import { env } from "@renown/env/server";
import { z } from "zod";

const STEAM_AVATAR_HOSTS = new Set([
	"avatars.akamai.steamstatic.com",
	"avatars.cloudflare.steamstatic.com",
	"avatars.fastly.steamstatic.com",
	"avatars.steamstatic.com",
	"steamcdn-a.akamaihd.net",
]);
const STEAM_COMMUNITY_PROFILE_URL = "https://steamcommunity.com/profiles/";

const steamProfileResponseSchema = z
	.object({
		response: z
			.object({
				players: z
					.array(
						z
							.object({
								avatarfull: z.string().url().max(512).optional(),
								personaname: z.string().min(1).max(128),
								steamid: z.string().regex(/^\d{17}$/),
							})
							.passthrough()
					)
					.max(1),
			})
			.strict(),
	})
	.strict();

export type SteamUser = {
	id: string;
	createdAt: Date;
	updatedAt: Date;
	email: string;
	emailVerified: boolean;
	name: string;
	image?: string | null;
};

export type SteamProfile = {
	image?: string;
	name: string;
};

export function hasUserId(value: unknown): value is { userId: string } {
	return (
		typeof value === "object" &&
		value !== null &&
		"userId" in value &&
		typeof value.userId === "string"
	);
}

export function isSteamUser(value: unknown): value is SteamUser {
	return (
		typeof value === "object" &&
		value !== null &&
		"id" in value &&
		typeof value.id === "string" &&
		"createdAt" in value &&
		value.createdAt instanceof Date &&
		"updatedAt" in value &&
		value.updatedAt instanceof Date &&
		"email" in value &&
		typeof value.email === "string" &&
		"emailVerified" in value &&
		typeof value.emailVerified === "boolean" &&
		"name" in value &&
		typeof value.name === "string"
	);
}

function isSteamAvatarURL(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === "https:" && STEAM_AVATAR_HOSTS.has(url.hostname);
	} catch {
		return false;
	}
}

export function getSteamProfileUpdates(
	user: SteamUser,
	profile: SteamProfile
): Partial<Pick<SteamUser, "image" | "name">> {
	const updates: Partial<Pick<SteamUser, "image" | "name">> = {};
	if (user.name !== profile.name) {
		updates.name = profile.name;
	}
	if (profile.image && user.image !== profile.image) {
		updates.image = profile.image;
	}
	return updates;
}

function readSteamXMLTag(
	body: string,
	tag: "avatarFull" | "steamID" | "steamID64"
): string | undefined {
	const match = new RegExp(
		`<${tag}>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))</${tag}>`
	).exec(body);
	const value = match?.[1] ?? match?.[2];
	return value?.trim() || undefined;
}

function parseSteamCommunityProfile(
	body: string,
	steamId: string
): SteamProfile | null {
	if (body.length > 256_000 || readSteamXMLTag(body, "steamID64") !== steamId) {
		return null;
	}
	const name = readSteamXMLTag(body, "steamID");
	if (!name) {
		return null;
	}
	const avatar = readSteamXMLTag(body, "avatarFull");
	return {
		...(avatar && isSteamAvatarURL(avatar) ? { image: avatar } : {}),
		name,
	};
}

async function fetchSteamWebAPIProfile(
	steamId: string
): Promise<SteamProfile | null> {
	if (!env.STEAM_API_KEY) {
		return null;
	}

	const profileURL = new URL(
		"https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/"
	);
	profileURL.searchParams.set("key", env.STEAM_API_KEY);
	profileURL.searchParams.set("steamids", steamId);
	try {
		const response = await fetch(profileURL, {
			headers: { accept: "application/json" },
			signal: AbortSignal.timeout(5000),
		});
		if (!response.ok) {
			return null;
		}
		const parsed = steamProfileResponseSchema.safeParse(await response.json());
		const player = parsed.success
			? parsed.data.response.players.find((entry) => entry.steamid === steamId)
			: undefined;
		if (!player) {
			return null;
		}
		return {
			...(player.avatarfull && isSteamAvatarURL(player.avatarfull)
				? { image: player.avatarfull }
				: {}),
			name: player.personaname,
		};
	} catch {
		return null;
	}
}

async function fetchSteamCommunityProfile(
	steamId: string
): Promise<SteamProfile | null> {
	const profileURL = new URL(steamId, STEAM_COMMUNITY_PROFILE_URL);
	profileURL.searchParams.set("xml", "1");
	try {
		const response = await fetch(profileURL, {
			headers: { accept: "application/xml, text/xml" },
			signal: AbortSignal.timeout(5000),
		});
		if (!response.ok) {
			return null;
		}
		return parseSteamCommunityProfile(await response.text(), steamId);
	} catch {
		return null;
	}
}

export async function fetchSteamProfile(
	steamId: string
): Promise<SteamProfile | null> {
	return (
		(await fetchSteamWebAPIProfile(steamId)) ??
		(await fetchSteamCommunityProfile(steamId))
	);
}
