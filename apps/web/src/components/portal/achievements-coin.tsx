// An achievement's coin, struck in the metal of its tier: TF2's campaign
// coin grades Gravel, Bronze, Silver, Australium. Unstruck, it is a blank of
// tan card with the emblem as a shadow.

import type {
	AchievementDefinition,
	AchievementEmblem,
} from "@renown/game-data";
import { ACHIEVEMENT_TIERS } from "@renown/game-data";
import { type CSSProperties, useId } from "react";

import "../../styles/achievements.css";

const ROBOT_ICONS = "/assets/renown/robots";

type Metal = readonly [string, string, string];

/** The coin of a tier that is not reached yet. */
const LOCKED: Metal = ["#d8cfbb", "#b9ae99", "#8f8573"];

/** The metal of each tier: light, mid and dark, for the coin's gradients. */
const METALS: Record<string, Metal> = {
	australium: ["#fff1a8", "#e7b53b", "#9a6a14"],
	bronze: ["#f1b98a", "#b8693a", "#5f2f14"],
	gravel: ["#c9c4bb", "#8d877d", "#4c4842"],
	locked: LOCKED,
	silver: ["#f6f7f8", "#aeb4ba", "#5d646b"],
};

/** A tier's metal id and its light, mid and dark; "locked" below Gravel. */
function tierMetal(tier: number) {
	const id = ACHIEVEMENT_TIERS[tier]?.id ?? "locked";
	return { colors: METALS[id] ?? LOCKED, id };
}

/** A tier's metal as CSS colours for the card and the tier tally. */
export function metalStyle(tier: number): CSSProperties {
	const [, mid, dark] = tierMetal(tier).colors;
	return { "--metal": mid, "--metal-dark": dark } as CSSProperties;
}

/** A small mark for the few feats without a TF2 icon of their own. */
function Mark({ mark }: { mark: "book" | "clock" | "stamp" }) {
	if (mark === "clock") {
		return (
			<g fill="#2a2725">
				<path d="M44 14h12v6h-3v4h-6v-4h-3z" />
				<path
					clipRule="evenodd"
					d="M50 24a24 24 0 1 1 0 48 24 24 0 0 1 0-48zm0 7a17 17 0 1 0 0 34 17 17 0 0 0 0-34zm-3 4h6v14l7 7-4 4-9-9z"
					fillRule="evenodd"
				/>
			</g>
		);
	}
	if (mark === "book") {
		return (
			<g>
				<path d="M22 28c9-4 19-4 28 2v44c-9-6-19-6-28-2z" fill="#9c3229" />
				<path d="M78 28c-9-4-19-4-28 2v44c9-6 19-6 28-2z" fill="#b8383b" />
				<path d="M50 30v44" stroke="#2a2725" strokeWidth="3" />
				<path
					d="M28 38c6-2 12-2 17 1M28 46c6-2 12-2 17 1M55 39c5-3 11-3 17-1M55 47c5-3 11-3 17-1"
					fill="none"
					stroke="#f3e9cf"
					strokeLinecap="round"
					strokeWidth="2.5"
				/>
			</g>
		);
	}
	return (
		<g>
			<rect fill="#f6efd9" height="50" rx="2" width="42" x="29" y="25" />
			<rect fill="#5885a2" height="34" width="30" x="35" y="31" />
			<path d="M35 58l9-12 7 8 5-5 9 11v5H35z" fill="#395a70" />
			<circle cx="58" cy="39" fill="#e7b53b" r="4" />
			<path
				d="M29 25h42v50H29z"
				fill="none"
				stroke="#f6efd9"
				strokeDasharray="0 6.25"
				strokeLinecap="round"
				strokeWidth="5"
			/>
		</g>
	);
}

function Emblem({ emblem }: { emblem: AchievementEmblem }) {
	if (emblem.kind === "mark") {
		return <Mark mark={emblem.mark} />;
	}
	const src =
		emblem.kind === "robot" ? `${ROBOT_ICONS}/${emblem.icon}.png` : emblem.src;
	return (
		<image
			height="56"
			href={src}
			preserveAspectRatio="xMidYMid meet"
			width="56"
			x="22"
			y="22"
		/>
	);
}

/** TF2's own achievement and upgrade pictures fill their square, so their
 * shadow is a plain block: they go grey and stay a picture. */
function fillsItsSquare(emblem: AchievementEmblem): boolean {
	return emblem.kind === "art" && emblem.src.includes("/upgrades/");
}

/** One achievement's coin, in the metal of its tier. tier -1 is unstruck:
 * a blank of tan card with the emblem as a shadow. */
export function AchievementCoin({
	definition,
	size = 96,
	tier,
}: {
	definition: AchievementDefinition;
	size?: number;
	tier: number;
}) {
	const id = useId();
	const { colors, id: metalId } = tierMetal(tier);
	const [light, mid, dark] = colors;
	const struck = tier >= 0;
	return (
		<svg
			aria-hidden="true"
			className="ac-coin"
			data-tier={metalId}
			height={size}
			viewBox="0 0 100 100"
			width={size}
		>
			<defs>
				<linearGradient id={`${id}-rim`} x1="0" x2="1" y1="0" y2="1">
					<stop offset="0" stopColor={light} />
					<stop offset="0.55" stopColor={mid} />
					<stop offset="1" stopColor={dark} />
				</linearGradient>
				<radialGradient cx="0.38" cy="0.3" id={`${id}-face`} r="0.8">
					<stop offset="0" stopColor={light} />
					<stop offset="0.6" stopColor={mid} />
					<stop offset="1" stopColor={dark} />
				</radialGradient>
				{metalId === "gravel" ? (
					<filter id={`${id}-grit`}>
						<feTurbulence
							baseFrequency="0.9"
							numOctaves="2"
							type="fractalNoise"
						/>
						<feColorMatrix values="0 0 0 0 0.2  0 0 0 0 0.19  0 0 0 0 0.17  0 0 0 0.55 0" />
						<feComposite in2="SourceGraphic" operator="in" />
					</filter>
				) : null}
				<clipPath id={`${id}-clip`}>
					<circle cx="50" cy="50" r="34" />
				</clipPath>
			</defs>

			{struck ? (
				<>
					{/* Reeded edge, then the rim, then the sunk face. */}
					<circle
						cx="50"
						cy="50"
						fill={dark}
						r="48"
						stroke={dark}
						strokeDasharray="1.6 1.4"
						strokeWidth="3"
					/>
					<circle cx="50" cy="50" fill={`url(#${id}-rim)`} r="45" />
					<circle cx="50" cy="50" fill={dark} opacity="0.55" r="37.5" />
					<circle cx="50" cy="50" fill={`url(#${id}-face)`} r="36" />
					{metalId === "gravel" ? (
						<circle
							cx="50"
							cy="50"
							fill="#000"
							filter={`url(#${id}-grit)`}
							r="45"
						/>
					) : null}
					{/* The emblem sits in a dark well so every metal reads. */}
					<circle cx="50" cy="50" fill="#2a2725" opacity="0.18" r="30" />
					<g clipPath={`url(#${id}-clip)`}>
						<Emblem emblem={definition.emblem} />
					</g>
					{/* Tier pips struck into the rim. */}
					{ACHIEVEMENT_TIERS.map((entry, index) => {
						const angle = ((index - 1.5) * 18 * Math.PI) / 180;
						return (
							<circle
								cx={50 + Math.sin(angle) * 41}
								cy={50 + Math.cos(angle) * 41}
								fill={index <= tier ? light : dark}
								key={entry.id}
								r="2.4"
								stroke={dark}
								strokeWidth="0.8"
							/>
						);
					})}
				</>
			) : (
				<>
					<circle
						cx="50"
						cy="50"
						fill="rgba(42,39,37,0.06)"
						r="45"
						stroke="rgba(42,39,37,0.32)"
						strokeDasharray="5 4"
						strokeWidth="2.5"
					/>
					<g
						clipPath={`url(#${id}-clip)`}
						opacity={fillsItsSquare(definition.emblem) ? "0.5" : "0.22"}
						style={{
							filter: fillsItsSquare(definition.emblem)
								? "grayscale(1)"
								: "brightness(0)",
						}}
					>
						<Emblem emblem={definition.emblem} />
					</g>
				</>
			)}
		</svg>
	);
}
