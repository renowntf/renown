"use client";

// The badge a contract pays, shown as a medal, so a contract shows what it
// pays as a picture. Nearly every badge has the still of its 3D model; the
// painted and drawn medals (painted-medals.tsx) are their own chunk, loaded
// only for a badge without a model or a still that does not load.

import dynamic from "next/dynamic";

import { badgeModelName } from "../badge-3d/badge-models";
import { BadgeStill } from "../badge-3d/badge-still";

/** The medal's place while the painted one loads. */
function MedalPlace() {
	return <span aria-hidden="true" className="rn-medal" />;
}

const PaintedMedal = dynamic(
	() => import("./painted-medals").then((module) => module.PaintedMedal),
	{ loading: MedalPlace }
);

/** The medal of a badge: its 3D model's still (#263), else its painting. */
export function Medal({ badge }: { badge: string }) {
	const art = <PaintedMedal badge={badge} />;
	const model = badgeModelName({ badge, kind: "medal" });
	return model ? (
		<BadgeStill
			className="rn-medal"
			fallback={art}
			label={`${badge} badge`}
			name={model}
			size={64}
		/>
	) : (
		art
	);
}
