"use client";

// The merc's real TF2 loadout: what each class has equipped in TF2 itself,
// read by the API from the Steam backpack (GET /api/renown/loadout/me, or
// /player/:steamId for a public profile; Engineering's routes). The answer is
// the TfLoadout of game-data tf-loadout.ts, read by a parser here so a
// malformed answer never reaches the 3D merc.

import { env } from "@renown/env/web";
import type {
	TfClassId,
	TfClassLoadout,
	TfLoadout,
	TfPosition,
	TfWornItem,
} from "@renown/game-data";
import {
	cleanStrangeCounters,
	TF_QUALITIES,
	TF_QUALITY_DECORATED,
	TF_WEARS,
} from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";
import { type ClassCatalog, tfCatalog } from "@/lib/tf-stage-renown/catalog";

import { reloadMyCosmetics } from "../cosmetics/my-cosmetics";
import { type LastRun, parseLastRun } from "./loadout-upgrades";
import { keptTfLoadouts } from "./tf-loadout-cache";
import { type PaintKits, warPaintName } from "./use-paint-kits";

/** Where the loadout was read: the Steam backpack, or the game server
 * (the plugin's fallback for a private backpack). */
export type TfLoadoutSource = "game" | "steam";

/** The classes of a public backpack that a game server saw after the last
 * Steam read, and when. */
export type SeenInGame = Partial<Record<TfClassId, string>>;

export type TfLoadoutState =
	| { kind: "signed-out" }
	| { kind: "loading" }
	/** The API has no loadout route yet, or failed: show stock. */
	| { kind: "missing" }
	/** The account has no Steam, so it has no TF2 loadout to read. */
	| { feature: SteamFeature; kind: "steam" }
	/** A private backpack still has its last run: the plugin records that. */
	| { kind: "private"; fetchedAt: string; lastRun: LastRun | null }
	| {
			kind: "ready";
			/** Null while the API sends no last run. */
			lastRun: LastRun | null;
			loadout: TfLoadout;
			seenInGame?: SeenInGame;
			source: TfLoadoutSource;
	  };

/** Reading a loadout again while it is on the screen. */
export type TfLoadoutCheck = "failed" | "idle" | "reading";

/** `source: "game"` in the answer; anything else is Steam. */
export function parseTfSource(value: unknown): TfLoadoutSource {
	if (!(value && typeof value === "object")) {
		return "steam";
	}
	const root = value as Record<string, unknown>;
	const inner =
		root.loadout && typeof root.loadout === "object"
			? (root.loadout as Record<string, unknown>)
			: root;
	return (root.source ?? inner.source) === "game" ? "game" : "steam";
}

const POSITIONS = new Set<TfPosition>([
	"building",
	"head",
	"melee",
	"misc",
	"misc2",
	"pda",
	"pda2",
	"primary",
	"secondary",
]);

const CLASSES = new Set([
	"demoman",
	"engineer",
	"heavy",
	"medic",
	"pyro",
	"scout",
	"sniper",
	"soldier",
	"spy",
]);

/** `seenInGame` of the answer: known classes with a real time only. */
export function parseSeenInGame(value: unknown): SeenInGame {
	const raw = (value as { seenInGame?: unknown } | null)?.seenInGame;
	const seen: SeenInGame = {};
	for (const [classId, at] of Object.entries(raw ?? {})) {
		if (
			CLASSES.has(classId) &&
			typeof at === "string" &&
			Number.isFinite(Date.parse(at))
		) {
			seen[classId as TfClassId] = at;
		}
	}
	return seen;
}

function whole(value: unknown): number | undefined {
	return typeof value === "number" && Number.isInteger(value) && value >= 0
		? value
		: undefined;
}

function readItem(raw: unknown): TfWornItem | null {
	if (!(raw && typeof raw === "object")) {
		return null;
	}
	const entry = raw as Record<string, unknown>;
	const defindex = whole(entry.defindex);
	const position = entry.position as TfPosition;
	if (defindex === undefined || !POSITIONS.has(position)) {
		return null;
	}
	const item: TfWornItem = {
		defindex,
		position,
		quality: whole(entry.quality) ?? 6,
	};
	const paint = whole(entry.paint);
	if (paint !== undefined && paint <= 0xff_ff_ff) {
		item.paint = paint;
	}
	const paintBlu = whole(entry.paintBlu);
	if (paintBlu !== undefined && paintBlu <= 0xff_ff_ff) {
		item.paintBlu = paintBlu;
	}
	for (const key of [
		"style",
		"effect",
		"killstreak",
		"sheen",
		"renownSheen",
	] as const) {
		const value = whole(entry[key]);
		if (value !== undefined) {
			item[key] = value;
		}
	}
	if (entry.australium === true) {
		item.australium = true;
	}
	const warPaint = whole(entry.warPaint);
	if (warPaint !== undefined && warPaint <= 65_535) {
		item.warPaint = warPaint;
	}
	const wear = whole(entry.wear);
	if (wear !== undefined && TF_WEARS[wear]) {
		item.wear = wear;
	}
	const strange = cleanStrangeCounters(entry.strange);
	if (strange) {
		item.strange = strange;
	}
	if (typeof entry.customName === "string" && entry.customName.trim()) {
		item.customName = entry.customName.slice(0, 40);
	}
	return item;
}

/** Reads a TfLoadout (bare, or as `{ loadout }`); null when it is not one. */
export function parseTfLoadout(value: unknown): TfLoadout | null {
	const root =
		value && typeof value === "object" && "loadout" in value
			? (value as { loadout: unknown }).loadout
			: value;
	if (!(root && typeof root === "object")) {
		return null;
	}
	const answer = root as Record<string, unknown>;
	const fetchedAt =
		typeof answer.fetchedAt === "string"
			? answer.fetchedAt
			: new Date().toISOString();
	const classes: TfLoadout["classes"] = {};
	if (answer.classes && typeof answer.classes === "object") {
		for (const [classId, list] of Object.entries(answer.classes)) {
			if (!(CLASSES.has(classId) && Array.isArray(list))) {
				continue;
			}
			const items: TfClassLoadout = [];
			for (const raw of list) {
				const item = readItem(raw);
				if (item && !items.some((entry) => entry.position === item.position)) {
					items.push(item);
				}
			}
			classes[classId as keyof TfLoadout["classes"]] = items;
		}
	} else if (answer.private !== true) {
		return null;
	}
	return { classes, fetchedAt, private: answer.private === true };
}

/**
 * Asks the API for a loadout: the signed-in merc's, or a merc's by Steam id.
 * With `refresh` Steam is read again. The merc's own TF2 taunts come from that
 * read too, with their cosmetics, so those are asked for again after it, and
 * the squad on the other screens takes the new gear.
 */
export async function askTfLoadout(
	steamId: string | undefined,
	refresh: boolean,
	signal?: AbortSignal
): Promise<Response> {
	const path = steamId
		? `/api/renown/loadout/player/${encodeURIComponent(steamId)}`
		: "/api/renown/loadout/me";
	const url = new URL(path, env.NEXT_PUBLIC_SERVER_URL);
	if (refresh) {
		url.searchParams.set("refresh", "1");
	}
	const response = await fetch(url, {
		cache: "no-store",
		credentials: "include",
		signal,
	});
	if (refresh && !steamId && response.ok) {
		keptTfLoadouts.clear();
		reloadMyCosmetics();
	}
	return response;
}

/**
 * The loadout of the signed-in merc (steamId omitted) or of a merc by Steam
 * id. refresh() reads it again; what is on the screen stays until the new
 * answer is there, and `check` says how that goes.
 */
export function useTfLoadout(
	authenticated: boolean,
	steamId?: string
): { check: TfLoadoutCheck; refresh: () => void; state: TfLoadoutState } {
	const [state, setState] = useState<TfLoadoutState>({ kind: "loading" });
	const [check, setCheck] = useState<TfLoadoutCheck>("idle");
	/** Whose loadout is on the screen; null while there is none. */
	const shown = useRef<string | null>(null);
	const [round, setRound] = useState(0);
	const refresh = useCallback(() => setRound((value) => value + 1), []);
	useEffect(() => {
		if (!(steamId || authenticated)) {
			shown.current = null;
			setCheck("idle");
			setState({ kind: "signed-out" });
			return;
		}
		const who = steamId ?? "me";
		const again = shown.current === who;
		setCheck(again ? "reading" : "idle");
		if (!again) {
			shown.current = null;
			setState({ kind: "loading" });
		}
		const show = (next: TfLoadoutState) => {
			shown.current = who;
			setCheck("idle");
			setState(next);
		};
		const fail = () => {
			if (again) {
				setCheck("failed");
			} else {
				setState({ kind: "missing" });
			}
		};
		const controller = new AbortController();
		askTfLoadout(steamId, round > 0, controller.signal)
			.then(async (response) => {
				const feature = await steamRequiredIn(response);
				if (feature) {
					show({ feature, kind: "steam" });
					return;
				}
				const answer: unknown = response.ok ? await response.json() : null;
				const loadout = parseTfLoadout(answer);
				const lastRun = parseLastRun(answer);
				if (!loadout) {
					fail();
				} else if (loadout.private) {
					show({ fetchedAt: loadout.fetchedAt, kind: "private", lastRun });
				} else {
					show({
						kind: "ready",
						lastRun,
						loadout,
						seenInGame: parseSeenInGame(answer),
						source: parseTfSource(answer),
					});
				}
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					fail();
				}
			});
		return () => controller.abort();
	}, [authenticated, steamId, round]);
	return { check, refresh, state };
}

const KILLSTREAK_TIERS = [
	"",
	"Killstreak",
	"Specialized Killstreak",
	"Professional Killstreak",
];

/** TF2 drops "The" from a name that has words before it. */
const LEADING_THE = /^The /;

/** Qualities TF2 leaves out of the name: Normal, Unique, and Decorated
 * Weapon, whose name starts with its war paint instead. */
const UNNAMED_QUALITIES = new Set([0, 6, TF_QUALITY_DECORATED]);

/**
 * The name TF2 shows for a worn item: its quality first (not for Unique,
 * Normal or Decorated Weapon), then Killstreak and Australium, then the
 * item's name. A decorated weapon reads as in the backpack: its war paint
 * before the weapon and its wear after, "Night Owl Sniper Rifle
 * (Field-Tested)"; the war paint is left out while its name is not known.
 * A custom name stands in quotes instead.
 */
export function tfItemTitle(
	name: string,
	item: TfWornItem,
	paintKits?: PaintKits
): string {
	if (item.customName) {
		return `"${item.customName}"`;
	}
	const words: string[] = [];
	const quality = TF_QUALITIES[item.quality];
	if (quality && !UNNAMED_QUALITIES.has(item.quality)) {
		words.push(quality.label);
	}
	const streak = KILLSTREAK_TIERS[item.killstreak ?? 0];
	if (streak) {
		words.push(streak);
	}
	if (item.australium) {
		words.push("Australium");
	}
	const warPaint = warPaintName(item, paintKits);
	if (warPaint) {
		words.push(warPaint);
	}
	const wear = item.wear === undefined ? undefined : TF_WEARS[item.wear];
	if (words.length === 0 && !wear) {
		return name;
	}
	const title = [...words, name.replace(LEADING_THE, "")].join(" ");
	return wear ? `${title} (${wear})` : title;
}

/** The class's TF2 item catalog, once it is in; null until then. */
export function useTfCatalog(classId: TfClassId): ClassCatalog | null {
	const [catalog, setCatalog] = useState<{
		classId: TfClassId;
		value: ClassCatalog;
	} | null>(null);
	useEffect(() => {
		let live = true;
		tfCatalog(classId)
			.then((value) => live && setCatalog({ classId, value }))
			.catch(() => {
				// No catalog: the cards keep the stock names.
			});
		return () => {
			live = false;
		};
	}, [classId]);
	return catalog?.classId === classId ? catalog.value : null;
}
