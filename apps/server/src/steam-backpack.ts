import {
	loadoutFromBackpack,
	type SteamBackpackItem,
	tauntItemsOf,
	type TfLoadout,
} from "@renown/game-data";
import { z } from "zod";

// One read of a merc's Steam backpack (IEconItems_440 GetPlayerItems) with the
// Web API key, as the loadout each class wears. Only defindexes, qualities and
// looks are passed on, and which of our taunts are in it: no item ids, no
// trade data. Who may call this, and how
// often, is steam-loadout-cache.ts's business.

const STEAM_API = "https://api.steampowered.com";
export const STEAM_ID = /^[0-9]{17}$/;
/** Steam answers within this time or the read counts as unavailable. */
const TIMEOUT_MS = 8000;
/** A backpack has at most a few thousand items; more is not an answer. */
const MAX_ITEMS = 10_000;

export type SteamLoadout =
	| {
			kind: "public";
			loadout: TfLoadout;
			/** Catalog items of the taunts in the backpack, equipped or not. */
			taunts: string[];
	  }
	| { at: number; kind: "private" }
	/** No Steam key on this API. */
	| { kind: "off" }
	/** Steam did not answer, or answered something else than a backpack. */
	| { kind: "unavailable" };

const answerSchema = z.object({
	result: z.object({
		items: z.array(z.unknown()).max(MAX_ITEMS).optional(),
		status: z.number(),
	}),
});

const itemSchema = z.object({
	attributes: z
		.array(
			z.object({
				defindex: z.number().int(),
				float_value: z.number().optional(),
				value: z.union([z.number(), z.string()]).optional(),
			})
		)
		.max(128)
		.optional(),
	custom_name: z.string().max(256).optional(),
	defindex: z.number().int().nonnegative().max(1_000_000),
	equipped: z
		.array(z.object({ class: z.number().int(), slot: z.number().int() }))
		.max(64),
	quality: z.number().int().nonnegative().max(255).optional(),
	style: z.number().int().nonnegative().max(255).optional(),
});

/** Steam's GetPlayerItems answer as a loadout, or why there is none. */
export function readBackpackAnswer(body: unknown, now: number): SteamLoadout {
	const parsed = answerSchema.safeParse(body);
	if (!parsed.success) {
		return { kind: "unavailable" };
	}
	const { items, status } = parsed.data.result;
	// 15: the backpack is private.
	if (status === 15) {
		return { at: now, kind: "private" };
	}
	if (status !== 1) {
		return { kind: "unavailable" };
	}
	// Only equipped items count for the loadout, and any taunt for the taunts;
	// a malformed one is left out on its own.
	const equipped: SteamBackpackItem[] = [];
	const defindexes: number[] = [];
	for (const raw of items ?? []) {
		if (raw && typeof raw === "object" && "defindex" in raw) {
			defindexes.push(Number(raw.defindex));
		}
		if (
			!(raw && typeof raw === "object" && "equipped" in raw) ||
			!Array.isArray((raw as { equipped: unknown }).equipped)
		) {
			continue;
		}
		const item = itemSchema.safeParse(raw);
		if (item.success && item.data.equipped.length > 0) {
			equipped.push(item.data);
		}
	}
	return {
		kind: "public",
		loadout: loadoutFromBackpack(
			{ result: { items: equipped, status: 1 } },
			new Date(now)
		),
		taunts: tauntItemsOf(defindexes),
	};
}

/**
 * One GetPlayerItems call. The address holds the Web API key, so a failure
 * is never reported with it. Steam can answer a private backpack with an
 * error status and a body, so the body is read either way.
 */
export async function askSteam(
	key: string,
	steamId: string,
	now: number
): Promise<SteamLoadout> {
	const url = new URL("/IEconItems_440/GetPlayerItems/v0001/", STEAM_API);
	url.searchParams.set("key", key);
	url.searchParams.set("steamid", steamId);
	try {
		const response = await fetch(url, {
			headers: { Accept: "application/json" },
			redirect: "error",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		const body: unknown = await response.json().catch(() => null);
		return readBackpackAnswer(body, now);
	} catch {
		return { kind: "unavailable" };
	}
}
