"use client";

// The small parts of the squad lineup (squad-lineup.tsx): the places it
// stands up, a class's traced outline, the colour of a merc's spot, and
// where the flat outlines stand in for the models. An open slot has no
// outline: it is a plate on the floor (squad.css .sq-spot.is-open).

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

/** The class a merc with no class stands in: the classes the squad still
 * lacks, in the order an MvM team usually fills them. */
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
			/** The class it stands in: its own, or for a merc with no class
			 * yet the one the squad lacks most (FILL_ORDER). Its model shows
			 * in full colour; its outline only while the model cannot. */
			shape: TfClassId;
	  }
	| { kind: "open"; slot: LineupOpenSlot };

/**
 * The lineup's places in squad order: the mercs, each with the outline it
 * shows, then the open ones.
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
		list.push({ kind: "open", slot });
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
 * would, painted RED: the flat lineup (no WebGL, a low-power device), and a
 * merc whose model could not be drawn. Never a black shape.
 */
export function ClassShape({ classId }: { classId: TfClassId }) {
	const id = useId();
	const [x, y, width, height] = SHAPE_BOX;
	return (
		<svg
			aria-hidden="true"
			className="sq-shape is-merc"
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
