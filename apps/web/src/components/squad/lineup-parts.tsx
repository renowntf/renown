"use client";

// The small parts of the squad lineup (squad-lineup.tsx): the colour of a
// merc's spot, and where the flat outlines (class-shape.tsx) stand in for the
// models. The places themselves are in lineup-columns.ts. An open
// slot has no outline: it is a plate on the floor (squad.css .sq-spot.is-open).

import type { RefObject } from "react";
import { useEffect, useState } from "react";
import { hasWebGL } from "@/lib/low-perf/store";

import { lookOf } from "../cosmetics/card-look";
import type { usePlayerLooks } from "../cosmetics/player-looks";
import type { CardLook, CosmeticItem } from "../cosmetics/types";
import { lowPowerDevice } from "../portal/merc-stage-kit";
import type { Column } from "./lineup-columns";
import type { LineupMerc } from "./lineup-types";

/** True where the flat outlines should stand in for the models. */
export function wantsFlat(): boolean {
	if (lowPowerDevice()) {
		return true;
	}
	if (Math.min(window.screen.width, window.screen.height) < 330) {
		return true;
	}
	return !hasWebGL();
}

export function plateLook(
	merc: LineupMerc,
	equipped: ReturnType<typeof usePlayerLooks>,
	catalog: readonly CosmeticItem[]
): CardLook {
	return lookOf(
		{
			avatarUrl: merc.avatarUrl ?? null,
			displayName: merc.displayName,
			team: "red",
			...(merc.steamId ? { steamId: merc.steamId } : {}),
		},
		merc.steamId ? equipped.get(merc.steamId) : undefined,
		catalog
	);
}

/** The colour of the spot a merc stands on. */
export function spotOf(column: Column): string {
	if (column.kind === "open") {
		return "open";
	}
	const { merc } = column;
	if (merc.mvp) {
		return "mvp";
	}
	if (merc.status?.tone === "readied") {
		return "ready";
	}
	if (merc.status && merc.status.tone !== "waiting") {
		return merc.status.tone;
	}
	return merc.you ? "you" : "plain";
}

/** The lineup's width in pixels, followed as the page resizes. */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
	const [width, setWidth] = useState(0);
	useEffect(() => {
		const node = ref.current;
		if (!node) {
			return;
		}
		const watch = new ResizeObserver(([entry]) => {
			setWidth(Math.round(entry?.contentRect.width ?? 0));
		});
		watch.observe(node);
		return () => watch.disconnect();
	}, [ref]);
	return width;
}

/** The height of a box in pixels, 0 until it is measured. */
export function useHeight(ref: RefObject<HTMLElement | null>): number {
	const [height, setHeight] = useState(0);
	useEffect(() => {
		const node = ref.current;
		if (!node) {
			return;
		}
		const watch = new ResizeObserver(([entry]) => {
			setHeight(Math.round(entry?.contentRect.height ?? 0));
		});
		watch.observe(node);
		return () => watch.disconnect();
	}, [ref]);
	return height;
}
