"use client";

// The badge a contract pays, shown as a medal: a ribbon, a metal rim, an
// enamel face and one emblem. Every named badge has its own painted medal, so
// a contract shows what it pays as a picture. A badge not painted yet gets a
// plain drawn star medal in the same shape.

import type { ServiceMetal, ServiceYearBadge } from "@renown/game-data";
import { SMISSMAS_BADGES } from "@renown/game-data";
import { useId } from "react";

import { BadgeStill } from "../badge-3d/badge-model-3d";
import { badgeModelName } from "../badge-3d/badge-models";
import { SmissmasMedal } from "./smissmas-medals";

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

/** The painted or drawn medal of a badge. */
export function PaintedMedal({ badge }: { badge: string }) {
	const name = badge.toLowerCase();
	const smissmas = SMISSMAS_BADGES[name];
	if (smissmas) {
		return <SmissmasMedal badge={badge} emblem={smissmas} />;
	}
	if (PAINTED.has(name)) {
		return (
			// biome-ignore lint/performance/noImgElement: small local painting
			<img
				alt={`${badge} badge`}
				className="rn-medal"
				decoding="async"
				height={64}
				loading="lazy"
				src={`${MEDAL_ART}/${name.replaceAll(" ", "-")}.webp`}
				width={64}
			/>
		);
	}
	return <StarMedal badge={badge} />;
}

const SERVICE_METALS: Record<ServiceMetal, readonly [string, string, string]> =
	{
		australium: ["#fff1a8", "#e0a81e", "#7a5208"],
		bronze: ["#f2bf91", "#b0693a", "#5a2f14"],
		silver: ["#f7f9fb", "#aab3bd", "#4d5560"],
	};

/** A Years of service medal: a Mann Co. service medal on a RED and BLU
 *  ribbon with the year struck on its face. Bronze for the first year,
 *  silver for the second, Australium after, with a laurel every fifth year. */
export function ServiceMedal({
	badge,
	locked = false,
}: {
	badge: ServiceYearBadge;
	/** Not served yet: drawn as a blank strike. */
	locked?: boolean;
}) {
	const art = <PaintedServiceMedal badge={badge} locked={locked} />;
	const model = locked
		? null
		: badgeModelName({ kind: "service", years: badge.years });
	return model ? (
		<BadgeStill
			className="rn-medal rn-service"
			fallback={art}
			label={`${badge.name} badge`}
			name={model}
			size={64}
		/>
	) : (
		art
	);
}

/** The drawn Years of service medal. */
function PaintedServiceMedal({
	badge,
	locked,
}: {
	badge: ServiceYearBadge;
	locked: boolean;
}) {
	const id = useId();
	const [light, mid, dark] = SERVICE_METALS[badge.metal];
	const rim = `${id}-rim`;
	const face = `${id}-face`;
	const label = String(badge.years);
	return (
		<svg
			aria-label={`${badge.name} badge`}
			className="rn-medal rn-service"
			data-locked={locked}
			data-metal={badge.metal}
			role="img"
			viewBox="0 0 64 64"
		>
			<defs>
				<linearGradient id={rim} x1="0.15" x2="0.85" y1="0.05" y2="0.95">
					<stop offset="0" stopColor={light} />
					<stop offset="0.5" stopColor={mid} />
					<stop offset="1" stopColor={dark} />
				</linearGradient>
				<radialGradient cx="0.36" cy="0.3" id={face} r="0.8">
					<stop offset="0" stopColor={light} />
					<stop offset="0.6" stopColor={mid} />
					<stop offset="1" stopColor={dark} />
				</radialGradient>
			</defs>

			{/* Ribbon: RED, cream, BLU, folded behind the medal. */}
			<path d="M18 1h28l-5 21H23z" fill="#3d5f78" />
			<path d="M18 1h9.4l-1.7 21H23z" fill="#b8383b" />
			<path d="M27.4 1h9.2l-.8 21h-7.6z" fill={CREAM} />
			<path d="M18 1h28l-.8 3.4H18.8z" fill="#fff" opacity=".2" />
			<path d="M21.6 15.5h20.8L41 22H23z" fill="#000" opacity=".3" />

			{badge.laurel ? (
				<g fill={mid} stroke={dark} strokeWidth=".6">
					{[0, 1, 2, 3, 4].map((leaf) => {
						const angle = 200 + leaf * 26;
						return (
							<g key={leaf}>
								<ellipse
									cx="32"
									cy="16.5"
									rx="2.4"
									ry="4.6"
									transform={`rotate(${angle} 32 39)`}
								/>
								<ellipse
									cx="32"
									cy="16.5"
									rx="2.4"
									ry="4.6"
									transform={`rotate(${-angle} 32 39)`}
								/>
							</g>
						);
					})}
				</g>
			) : null}

			{/* A cog-toothed rim, as on Mann Co.'s own seal, then the face. */}
			<g transform="translate(32 39)">
				{Array.from({ length: 16 }, (_, tooth) => (
					<rect
						fill={dark}
						height="5"
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed teeth
						key={tooth}
						rx="1"
						transform={`rotate(${tooth * 22.5}) translate(-3 -23.5)`}
						width="6"
					/>
				))}
			</g>
			<circle cx="32" cy="39" fill={`url(#${rim})`} r="20.5" />
			<circle cx="32" cy="39" fill={dark} r="16.4" />
			<circle cx="32" cy="39" fill={`url(#${face})`} r="15.6" />
			<text
				className="rn-service__year"
				fill={dark}
				fontSize={label.length > 1 ? 17 : 21}
				textAnchor="middle"
				x="32"
				y={label.length > 1 ? 45 : 46.5}
			>
				{label}
			</text>
			<text
				className="rn-service__year"
				fill={light}
				fontSize={label.length > 1 ? 17 : 21}
				opacity=".55"
				textAnchor="middle"
				x="31.4"
				y={label.length > 1 ? 44.3 : 45.8}
			>
				{label}
			</text>

			{/* The light on the rim. */}
			<path
				d="M14.5 31.5a19 19 0 0 1 20.5-11.3"
				fill="none"
				opacity=".6"
				stroke="#fff"
				strokeLinecap="round"
				strokeWidth="1.5"
			/>
		</svg>
	);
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
