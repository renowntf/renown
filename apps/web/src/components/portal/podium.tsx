"use client";

// The top three of a leaderboard, stood on a podium: first in the middle on
// the tallest plinth in Australium, second on silver to the left, third on
// bronze to the right. Each plinth carries a milled coin like a TF2 campaign
// medal. On a narrow column the podium folds into three stacked cards, first
// on top. The list under it carries on from fourth.
//
// When the board knows a place's TF2 class, that merc stands on the plinth in
// 3D, in their class's model and their own TF2 loadout, in TF2's stand pose
// for the weapon they hold (podium-stage.ts), with the name plate under the
// floor as on TF2's Mann vs. Machine end screen. A place with no class keeps
// its avatar. One WebGL canvas draws all three; three.js loads only once the
// podium comes near the screen (use-podium-stage.ts). Without WebGL, or on a
// low-power device, the merc's outline stands on the plinth instead, the one
// the lobby shows (squad/class-shape.tsx).
//
// With two places the pair stands in the middle on a shorter floor; with one,
// only the gold plinth (stand.css, by data-count).
//
// A podium is a board (board-gate.tsx): with no places it is left out whole,
// and a place nobody holds is left out too, never shown as open.
//
// The places and their rules: podium-places.ts. One place: podium-spot.tsx.
// Styles: src/styles/podium.css.

import type { ReactNode } from "react";
import { useMemo, useRef } from "react";

import {
	type PodiumLink,
	type PodiumPlace,
	podiumClassOf,
} from "./podium-places";
import { PlainLink, Spot } from "./podium-spot";
import { usePodiumStage } from "./use-podium-stage";

import "../../styles/podium.css";

export {
	type PodiumPlace,
	podiumInitials,
	podiumSquadMerc,
} from "./podium-places";

const INDEXES = [0, 1, 2] as const;

function noZone() {
	// A podium with no stage measures nothing.
}

export function Podium({
	entries,
	footer,
	label = "Top 3",
	link = PlainLink,
}: {
	/** The first three places, best first. Extra entries are ignored. */
	entries: readonly PodiumPlace[];
	/** Under the podium: a share line or a note. */
	footer?: ReactNode;
	label?: string;
	/** The link a plate uses, so records links stay inside the portal. */
	link?: PodiumLink;
}) {
	const places = INDEXES.map((index) => entries[index] ?? null);
	// The stage, mercs on their plinths, once any place has a class.
	const staged = places.some((place) => podiumClassOf(place) !== null);

	const setRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const zones = useRef<(HTMLSpanElement | null)[]>([null, null, null]);
	const zoneRefs = useMemo(
		() =>
			INDEXES.map((index) => (element: HTMLSpanElement | null) => {
				zones.current[index] = element;
			}),
		[]
	);
	const { drawn, live, mode } = usePodiumStage(
		staged,
		places,
		setRef,
		canvasRef,
		zones
	);

	if (entries.length === 0) {
		return null;
	}
	return (
		<section
			aria-label={label}
			className="pd"
			data-count={Math.min(3, entries.length)}
			data-mode={staged ? mode : undefined}
			data-stage={staged || undefined}
			data-state="ready"
		>
			<div className="pd__set" ref={setRef}>
				{live ? (
					// biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is never focusable; aria-hidden keeps the drawn effect out of the reading order
					<canvas aria-hidden="true" className="pd__canvas" ref={canvasRef} />
				) : null}
				<ol className="pd__stand">
					{INDEXES.map((index) => {
						const place = places[index];
						return place ? (
							<Spot
								classId={podiumClassOf(place)}
								drawn={drawn.has(index)}
								index={index}
								key={place.key}
								link={link}
								place={place}
								staged={staged}
								zoneRef={(staged && zoneRefs[index]) || noZone}
							/>
						) : null;
					})}
				</ol>
			</div>
			{footer ? <div className="pd__foot">{footer}</div> : null}
		</section>
	);
}
