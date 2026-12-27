// How each playlist plays, as a picture: the run from start to finish, one
// tile per beat, in the manner of TF2's own MvM wave bar (robot icons on tan
// tiles, giants and bosses on red). Every picture is TF2 art renown.tf already
// serves from the tf-assets store. The few things TF2 has no icon for (a
// control point, a drop point, the hatch, the fort, the perk cards) are drawn
// here as filled shapes, like the playlist emblems.
//
// This file, mode-plans.ts and styles/mode-plan.css are the same in apps/web
// (components/portal) and apps/fumadocs (components): the docs image does not
// install the site's packages, so apps/fumadocs/tests/mode-plan.test.ts holds
// the copies together and fails the moment they differ.

import type { CSSProperties, ReactNode } from "react";

import { MODE_PLAN_ORDER, MODE_PLANS } from "./mode-plans";

/** The drawings, as filled shapes on a 48 by 48 grid. */
const DRAWN: Readonly<Record<string, ReactNode>> = {
	// Three TF2 item cards, fanned, the middle one starred: the perk offer.
	cards: (
		<>
			<rect
				height="21"
				opacity=".7"
				rx="2.5"
				transform="rotate(-14 11 24)"
				width="14"
				x="4"
				y="13.5"
			/>
			<rect
				height="21"
				opacity=".7"
				rx="2.5"
				transform="rotate(14 37 24)"
				width="14"
				x="30"
				y="13.5"
			/>
			<rect height="27" rx="3" width="18" x="15" y="9" />
			<path
				className="mplan__cut"
				d="M24 15.2l2.2 4.9 5.3.6-4 3.6 1.2 5.2-4.7-2.7-4.7 2.7 1.2-5.2-4-3.6 5.3-.6z"
			/>
		</>
	),
	// A drop point: a map pin, its number cut out of it.
	drop: (
		<path d="M24 3.5c-8.6 0-15.5 6.7-15.5 15 0 10.6 12.1 22.3 15.5 26 3.4-3.7 15.5-15.4 15.5-26 0-8.3-6.9-15-15.5-15z" />
	),
	// The fort, as on the Defend the Fort emblem.
	fort: (
		<path
			clipRule="evenodd"
			d="M2 3h4.4v3h3.4V3h4.4v3h3.4V3H22v7.2l-2 2V22H4v-9.8l-2-2zm7.4 19h5.2v-4.4a2.6 2.6 0 0 0-5.2 0z"
			fillRule="evenodd"
			transform="scale(2)"
		/>
	),
	// The bomb hatch: a hole in a ring of hazard stripes.
	hatch: (
		<>
			<circle cx="24" cy="24" fill="#2a2725" r="20" />
			<circle
				cx="24"
				cy="24"
				fill="none"
				r="15.5"
				stroke="#e7b53b"
				strokeDasharray="6.087 6.087"
				strokeWidth="7"
			/>
			<circle cx="24" cy="24" fill="#0c0a09" r="9.5" />
		</>
	),
	// Round again: an arrow that closes on itself.
	loop: (
		<path d="M24 8a16 16 0 1 0 15.5 20h-6.4A10 10 0 1 1 24 14v6l10-9-10-9z" />
	),
	// Two price tags, one on the other: two modifiers stacked.
	tags: (
		<>
			<path
				d="M5 4h13.5L33 18.5 19.5 32 5 17.5z"
				opacity=".65"
				transform="translate(1 0)"
			/>
			<path
				clipRule="evenodd"
				d="M14 14h14l15 15.3L29.3 43 14 27.7zm7.3 4.2a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2z"
				fillRule="evenodd"
			/>
		</>
	),
	// The Civilian's umbrella, as on the Escort emblem.
	umbrella: (
		<g transform="scale(2)">
			<path d="M11.3 1h1.4v2.4h-1.4z" />
			<path d="M1.6 11.8a10.4 9.4 0 0 1 20.8 0 3.47 2.3 0 0 0-6.93 0 3.47 2.3 0 0 0-6.94 0 3.47 2.3 0 0 0-6.93 0z" />
			<path d="M11.1 9.6h1.8v9.6a3.1 3.1 0 0 1-6.2 0v-1h1.8v1a1.3 1.3 0 0 0 2.6 0z" />
		</g>
	),
};

function BeatArt({ art, assets }: { art: string; assets: string }) {
	if (art.startsWith("/")) {
		return (
			// biome-ignore lint/performance/noImgElement: a small TF2 icon served by renown.tf, sized in CSS
			<img
				alt=""
				decoding="async"
				height={64}
				loading="lazy"
				src={`${assets}${art}`}
				width={64}
			/>
		);
	}
	const [kind, mark] = art.split(":");
	// A control point is its letter on the round tile.
	if (kind === "point") {
		return <span className="mplan__letter">{mark}</span>;
	}
	return (
		<svg aria-hidden="true" viewBox="0 0 48 48">
			{DRAWN[kind]}
			{mark ? (
				<text className="mplan__cut" textAnchor="middle" x="24" y="26">
					{mark}
				</text>
			) : null}
		</svg>
	);
}

/**
 * One playlist's run as a picture. `assets` is where the art comes from: the
 * site itself by default, "https://renown.tf" in the manual. `compact` keeps
 * the tiles and their names and drops the notes, for a narrow card. `title`
 * puts the playlist's name on it, where the page around it does not.
 */
export function ModePlan({
	assets = "",
	compact = false,
	mode,
	title = false,
}: {
	assets?: string;
	compact?: boolean;
	mode: string;
	title?: boolean;
}) {
	const plan = MODE_PLANS[mode];
	if (!plan) {
		return null;
	}
	return (
		<figure
			aria-label={`How a ${plan.label} run goes`}
			className="mplan not-prose"
			data-compact={compact ? "" : undefined}
			data-mode={mode}
		>
			<figcaption className="mplan__head">
				<span className="mplan__title">
					{title ? plan.label : "How a run goes"}
				</span>
				<span className="mplan__badge">{plan.badge}</span>
			</figcaption>
			<ol
				className="mplan__track"
				style={{ "--mplan-beats": plan.beats.length } as CSSProperties}
			>
				{plan.beats.map((beat) => (
					<li className="mplan__beat" data-tone={beat.tone} key={beat.name}>
						<span
							className="mplan__tile"
							data-cover={beat.cover ? "" : undefined}
							data-round={beat.art.startsWith("point:") ? "" : undefined}
						>
							<BeatArt art={beat.art} assets={assets} />
						</span>
						<b className="mplan__name">{beat.name}</b>
						<span className="mplan__note">{beat.note}</span>
					</li>
				))}
			</ol>
			<p className="mplan__rule">{plan.rule}</p>
		</figure>
	);
}

/** Every playlist's picture, side by side, each under its name. */
export function ModePlans({ assets = "" }: { assets?: string }) {
	return (
		<div className="mplan-all not-prose">
			{MODE_PLAN_ORDER.map((mode) => (
				<ModePlan assets={assets} key={mode} mode={mode} title />
			))}
		</div>
	);
}
