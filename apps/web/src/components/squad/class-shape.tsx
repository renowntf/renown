"use client";

// The one waiting state of every merc drawn in 3D: the class's real outline,
// traced from its model (class-shapes.ts), painted RED, at the size and in
// the place the model will stand. It is part of the page, so it is there at
// the first paint with nothing to download, and the model fades in over it.
// The squad lineup (squad-lineup.tsx) stands it on each merc's plate; a merc
// alone on a stage (portal/merc-stage.tsx) has it `framed`. It stays where
// there is no 3D at all. Never a black shape, never a stretched icon.

import type { TfClassId } from "@renown/game-data";
import { useId } from "react";

import { CLASS_SHAPES, SHAPE_BOX, shapeBounds } from "./class-shapes";

import "../../styles/class-shape.css";

export function ClassShape({
	classId,
	framed = false,
}: {
	classId: TfClassId;
	/** Fit the frame the 3D stage gives a merc alone (merc-stage-scene.ts):
	 * his own height, in the middle. */
	framed?: boolean;
}) {
	const id = useId();
	// A record from the server may name a class there is no outline for.
	if (!CLASS_SHAPES[classId]) {
		return null;
	}
	const box = framed ? shapeBounds(classId) : SHAPE_BOX;
	return (
		<svg
			aria-hidden="true"
			className={framed ? "class-shape is-framed" : "class-shape sq-shape"}
			viewBox={box.join(" ")}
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
