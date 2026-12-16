"use client";

// The small parts of the squad lineup (squad-lineup.tsx): a class's traced
// outline, the colour of a merc's spot, and where the flat outlines stand in
// for the models. The places themselves are in lineup-columns.ts. An open
// slot has no outline: it is a plate on the floor (squad.css .sq-spot.is-open).

import type { TfClassId } from "@renown/game-data";
import type { RefObject } from "react";
import { useEffect, useId, useState } from "react";
import { lookOf } from "../cosmetics/card-look";
import type { usePlayerLooks } from "../cosmetics/player-looks";
import type { CardLook, CosmeticItem } from "../cosmetics/types";
import { hasWebGL, lowPowerDevice } from "../portal/merc-stage-kit";
import { CLASS_SHAPES, SHAPE_BOX } from "./class-shapes";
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

/**
 * A class's real outline, traced from its model, standing where the model
 * would, painted RED: the flat lineup (no WebGL, a low-power device), and a
 * merc whose model could not be drawn. Never a black shape.
 */
export function ClassShape({ classId }: { classId: TfClassId }) {
	const id = useId();
	const [x, y, width, height] = SHAPE_BOX;
	return (
		<svg
			aria-hidden="true"
			className="sq-shape"
			viewBox={`${x} ${y} ${width} ${height}`}
		>
			<defs>
				<linearGradient id={`${id}-paint`} x1="0" x2="0" y1="0" y2="1">
					<stop offset="0" stopColor="#b8473b" />
					<stop offset="0.55" stopColor="#8a2f29" />
					<stop offset="1" stopColor="#4a1d19" />
				</linearGradient>
			</defs>
			<path
				d={CLASS_SHAPES[classId]}
				fill={`url(#${id}-paint)`}
				fillRule="evenodd"
			/>
		</svg>
	);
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
