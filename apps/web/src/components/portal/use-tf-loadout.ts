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
import { TF_QUALITIES } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";
import { type ClassCatalog, tfCatalog } from "@/lib/tf-stage-renown/catalog";

import { type LastRun, parseLastRun } from "./loadout-upgrades";

/** Where the loadout was read: the Steam backpack, or the game server
 * (the plugin's fallback for a private backpack). */
export type TfLoadoutSource = "game" | "steam";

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
			source: TfLoadoutSource;
	  };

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
	for (const key of ["style", "effect", "killstreak", "sheen"] as const) {
		const value = whole(entry[key]);
		if (value !== undefined) {
			item[key] = value;
		}
	}
	if (entry.australium === true) {
		item.australium = true;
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
 * The loadout of the signed-in merc (steamId omitted) or of a merc by Steam
 * id. refresh() reads it again.
 */
export function useTfLoadout(
	authenticated: boolean,
	steamId?: string
): { refresh: () => void; state: TfLoadoutState } {
	const [state, setState] = useState<TfLoadoutState>({ kind: "loading" });
	const [round, setRound] = useState(0);
	const refresh = useCallback(() => setRound((value) => value + 1), []);
	useEffect(() => {
		if (!(steamId || authenticated)) {
			setState({ kind: "signed-out" });
			return;
		}
		setState({ kind: "loading" });
		const controller = new AbortController();
		const path = steamId
			? `/api/renown/loadout/player/${encodeURIComponent(steamId)}`
			: "/api/renown/loadout/me";
		const url = new URL(path, env.NEXT_PUBLIC_SERVER_URL);
		if (round > 0) {
			url.searchParams.set("refresh", "1");
		}
		fetch(url, {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then(async (response) => {
				const feature = await steamRequiredIn(response);
				if (feature) {
					setState({ feature, kind: "steam" });
					return;
				}
				const answer: unknown = response.ok ? await response.json() : null;
				const loadout = parseTfLoadout(answer);
				const lastRun = parseLastRun(answer);
				if (!loadout) {
					setState({ kind: "missing" });
				} else if (loadout.private) {
					setState({ fetchedAt: loadout.fetchedAt, kind: "private", lastRun });
				} else {
					setState({
						kind: "ready",
						lastRun,
						loadout,
						source: parseTfSource(answer),
					});
				}
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setState({ kind: "missing" });
				}
			});
		return () => controller.abort();
	}, [authenticated, steamId, round]);
	return { refresh, state };
}

const KILLSTREAK_TIERS = [
	"",
	"Killstreak",
	"Specialized Killstreak",
	"Professional Killstreak",
];

/**
 * The name TF2 shows for a worn item: its quality first (not for Unique or
 * Normal), then Killstreak and Australium, then the item's name. A custom
 * name stands in quotes instead, as in the backpack.
 */
export function tfItemTitle(name: string, item: TfWornItem): string {
	if (item.customName) {
		return `"${item.customName}"`;
	}
	const words: string[] = [];
	const quality = TF_QUALITIES[item.quality];
	if (quality && item.quality !== 6 && item.quality !== 0) {
		words.push(quality.label);
	}
	const streak = KILLSTREAK_TIERS[item.killstreak ?? 0];
	if (streak) {
		words.push(streak);
	}
	if (item.australium) {
		words.push("Australium");
	}
	return words.length > 0
		? `${words.join(" ")} ${name.replace(/^The /, "")}`
		: name;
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
