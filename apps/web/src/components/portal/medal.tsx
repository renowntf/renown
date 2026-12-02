"use client";

// The badge a contract pays, shown as a medal: a ribbon, a metal rim, an
// enamel face and one emblem. Every named badge has its own painted medal, so
// a contract shows what it pays as a picture. A badge not painted yet gets a
// plain drawn star medal in the same shape.

import { useId } from "react";

const MEDAL_ART = "/assets/renown/medals";

/** The badges that have a painted medal, by badge name. */
const PAINTED: ReadonlySet<string> = new Set([
	"backstab bulletin",
	"boss breaker",
	"buster control",
	"clean sightlines",
	"credit runner",
	"engineer shift",
	"field medic",
	"giant slayer",
	"hatch guardian",
	"heavy hitter",
	"hold the line",
	"killfeed regular",
	"nest breaker",
	"rough day",
	"season finisher",
	"tank buster",
	"team player",
	"wave sweep",
]);

const CREAM = "#f6ecd2";
const BRASS = ["#f3d58a", "#c08a2e", "#6f4713"] as const;

/** The medal of a badge. */
export function Medal({ badge }: { badge: string }) {
	const name = badge.toLowerCase();
	if (PAINTED.has(name)) {
		return (
			// biome-ignore lint/performance/noImgElement: small local painting
			<img
				alt={`${badge} badge`}
				className="rn-medal"
				decoding="async"
				height={64}
				src={`${MEDAL_ART}/${name.replaceAll(" ", "-")}.webp`}
				width={64}
			/>
		);
	}
	return <StarMedal badge={badge} />;
}

/** The plain medal for a badge without a painting yet. */
function StarMedal({ badge }: { badge: string }) {
	const id = useId();
	const [light, mid, dark] = BRASS;
	const rim = `${id}-rim`;
	const glow = `${id}-glow`;
	const shade = `${id}-shade`;
	return (
		<svg
			aria-label={`${badge} badge`}
			className="rn-medal"
			role="img"
			viewBox="0 0 64 64"
		>
			<defs>
				<linearGradient id={rim} x1="0.15" x2="0.85" y1="0.05" y2="0.95">
					<stop offset="0" stopColor={light} />
					<stop offset="0.5" stopColor={mid} />
					<stop offset="1" stopColor={dark} />
				</linearGradient>
				<radialGradient cx="0.34" cy="0.26" id={glow} r="0.75">
					<stop offset="0" stopColor="#fff" stopOpacity="0.42" />
					<stop offset="0.55" stopColor="#fff" stopOpacity="0" />
				</radialGradient>
				<linearGradient id={shade} x1="0" x2="0" y1="0" y2="1">
					<stop offset="0.45" stopColor="#000" stopOpacity="0" />
					<stop offset="1" stopColor="#000" stopOpacity="0.34" />
				</linearGradient>
			</defs>

			{/* Ribbon: two tails folded behind the medal. */}
			<path d="M17.5 1h29l-5.5 22h-18z" fill="#6b5a3c" />
			<path d="M27.5 1h9l-1.7 22h-5.6z" fill={CREAM} />
			<path d="M17.5 1h29l-.9 3.6h-27.2z" fill="#fff" opacity=".18" />
			<path d="M21.3 16h21.4L41 23H23z" fill="#000" opacity=".28" />

			{/* Rim, the groove inside it, then the enamel face. */}
			<circle cx="32" cy="39" fill={dark} r="23" />
			<circle cx="32" cy="38.2" fill={`url(#${rim})`} r="22.6" />
			<circle cx="32" cy="38.5" fill={dark} r="18.2" />
			<circle cx="32" cy="39" fill="#5f574d" r="17.2" />
			<circle cx="32" cy="39" fill={`url(#${glow})`} r="17.2" />
			<circle cx="32" cy="39" fill={`url(#${shade})`} r="17.2" />

			<g transform="translate(20.5 27.5) scale(0.958)">
				<path
					d="M12 1.8l3 6.7 7.3.8-5.5 4.9 1.6 7.2L12 17.7l-6.4 3.7 1.6-7.2L1.7 9.3 9 8.5z"
					fill="#000"
					opacity=".34"
					transform="translate(0 1.3)"
				/>
				<path
					d="M12 1.8l3 6.7 7.3.8-5.5 4.9 1.6 7.2L12 17.7l-6.4 3.7 1.6-7.2L1.7 9.3 9 8.5z"
					fill={CREAM}
				/>
			</g>

			{/* The light on the rim. */}
			<path
				d="M13.5 30.5a20.5 20.5 0 0 1 22-12.3"
				fill="none"
				opacity=".55"
				stroke="#fff"
				strokeLinecap="round"
				strokeWidth="1.6"
			/>
		</svg>
	);
}
