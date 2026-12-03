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
// low-power device, the class emblem stands in for the merc.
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
import { PlainLink, Spot, type SpotState } from "./podium-spot";
import { usePodiumStage } from "./use-podium-stage";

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
	loading = false,
	loadingText = "Opening the record books",
	openLabel = "Nobody here yet",
}: {
	/** The first three places, best first. Extra entries are ignored. */
	entries: readonly PodiumPlace[];
	/** Under the podium: a share line or a note. */
	footer?: ReactNode;
	label?: string;
	/** The link a plate uses, so records links stay inside the portal. */
	link?: PodiumLink;
	loading?: boolean;
	loadingText?: string;
	/** Under "Up for grabs" on a place nobody holds yet. */
	openLabel?: string;
}) {
	const places = INDEXES.map((index) =>
		loading ? null : (entries[index] ?? null)
	);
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

	return (
		<section
			aria-busy={loading || undefined}
			aria-label={label}
			className="pd"
			data-count={loading ? undefined : Math.min(3, entries.length)}
			data-mode={staged ? mode : undefined}
			data-stage={staged || undefined}
			data-state={loading ? "loading" : "ready"}
		>
			<div className="pd__set" ref={setRef}>
				{live ? (
					// biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is never focusable; aria-hidden keeps the drawn effect out of the reading order
					<canvas aria-hidden="true" className="pd__canvas" ref={canvasRef} />
				) : null}
				<ol className="pd__stand">
					{INDEXES.map((index) => {
						const place = places[index] ?? null;
						let state: SpotState = "open";
						if (loading) {
							state = "loading";
						} else if (place) {
							state = "taken";
						}
						return (
							<Spot
								classId={podiumClassOf(place)}
								drawn={drawn.has(index)}
								index={index}
								key={place?.key ?? `open-${index}`}
								link={link}
								openLabel={openLabel}
								place={place}
								staged={staged}
								state={state}
								zoneRef={staged ? zoneRefs[index] : noZone}
							/>
						);
					})}
				</ol>
			</div>
			{loading ? (
				<p aria-live="polite" className="pd__status" role="status">
					{loadingText}
				</p>
			) : null}
			{!loading && footer ? <div className="pd__foot">{footer}</div> : null}
		</section>
	);
}
