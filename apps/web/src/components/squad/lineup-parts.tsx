"use client";

// The small parts of the squad lineup (squad-lineup.tsx): the places it
// stands up, a class's traced outline, the colour of a merc's spot, and
// where the flat outlines stand in for the models.

import type { TfClassId } from "@renown/game-data";
import type { RefObject } from "react";
import { useEffect, useId, useState } from "react";
import { lookOf } from "../cosmetics/card-look";
import type { usePlayerLooks } from "../cosmetics/player-looks";
import type { CardLook, CosmeticItem } from "../cosmetics/types";
import { hasWebGL, lowPowerDevice } from "../portal/merc-stage-kit";
import { tfClassOf } from "../tf-class";
import { CLASS_SHAPES, SHAPE_BOX } from "./class-shapes";
import type { LineupMerc, LineupOpenSlot } from "./lineup-types";

/** The outline an open slot (or a merc with no class) shows: the classes the
 * squad still lacks, in the order an MvM team usually fills them. */
const FILL_ORDER: readonly TfClassId[] = [
	"soldier",
	"medic",
	"heavy",
	"demoman",
	"engineer",
	"scout",
	"pyro",
	"sniper",
	"spy",
];

export type Column =
	| {
			kind: "merc";
			merc: LineupMerc;
			/** The merc's class, or null when it is not known. */
			classId: TfClassId | null;
			/** The outline it shows until its model stands, or for good. */
			shape: TfClassId;
	  }
	| { kind: "open"; slot: LineupOpenSlot; shape: TfClassId };

/**
 * The lineup's places in squad order: the mercs, then the open ones, each
 * with the outline it shows.
 */
export function lineupColumns(
	mercs: readonly LineupMerc[],
	open: readonly LineupOpenSlot[],
	max: number
): readonly Column[] {
	const people = mercs.slice(0, max);
	const slots = open.slice(0, Math.max(0, max - people.length));
	const present = new Set(
		people.map((merc) => tfClassOf(merc.classId)).filter(Boolean)
	);
	const lacking = FILL_ORDER.filter((classId) => !present.has(classId));
	const pool = lacking.length > 0 ? lacking : FILL_ORDER;
	let next = 0;
	const filler = () => {
		const classId = pool[next % pool.length] as TfClassId;
		next += 1;
		return classId;
	};
	const list: Column[] = people.map((merc) => {
		const classId = tfClassOf(merc.classId);
		return {
			classId,
			kind: "merc",
			merc,
			shape: classId ?? filler(),
		};
	});
	for (const slot of slots) {
		list.push({ kind: "open", shape: filler(), slot });
	}
	return list;
}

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
 * would. "merc" is a merc whose model is on its way (or no WebGL), "unknown"
 * a merc with no class yet, "open" an empty place in the squad.
 */
export function ClassShape({
	classId,
	look,
}: {
	classId: TfClassId;
	look: "merc" | "unknown" | "open";
}) {
	const id = useId();
	const [x, y, width, height] = SHAPE_BOX;
	return (
		<svg
			aria-hidden="true"
			className={`sq-shape is-${look}`}
			viewBox={`${x} ${y} ${width} ${height}`}
		>
			{look === "merc" ? (
				<defs>
					<linearGradient id={`${id}-paint`} x1="0" x2="0" y1="0" y2="1">
						<stop offset="0" stopColor="#b8473b" />
						<stop offset="0.55" stopColor="#8a2f29" />
						<stop offset="1" stopColor="#4a1d19" />
					</linearGradient>
				</defs>
			) : null}
			<path
				d={CLASS_SHAPES[classId]}
				fill={look === "merc" ? `url(#${id}-paint)` : undefined}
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

/** What a column's outline shows as. */
export function shapeLook(column: Column): "merc" | "unknown" | "open" {
	if (column.kind === "open") {
		return "open";
	}
	return column.classId ? "merc" : "unknown";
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
	if (merc.status) {
		return merc.status.tone;
	}
	return merc.you ? "you" : "plain";
}

export function columnKey(column: Column): string {
	return column.kind === "open" ? column.slot.key : column.merc.key;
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
